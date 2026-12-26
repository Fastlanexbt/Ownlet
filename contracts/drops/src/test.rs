#![cfg(test)]
extern crate std;

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{contract, contractimpl, contracttype, testutils::{Address as _, Ledger}, Address, Bytes, BytesN, Env, String};

#[contracttype]
enum GK { Bal(Address), Ok(Address) }
#[contract]
pub struct Gated;
#[contractimpl]
impl Gated {
    pub fn approve(e: Env, who: Address) { e.storage().persistent().set(&GK::Ok(who), &true); }
    pub fn mint(e: Env, to: Address, amount: i128) { let b: i128 = e.storage().persistent().get(&GK::Bal(to.clone())).unwrap_or(0); e.storage().persistent().set(&GK::Bal(to), &(b + amount)); }
    pub fn balance(e: Env, id: Address) -> i128 { e.storage().persistent().get(&GK::Bal(id)).unwrap_or(0) }
    pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        if !e.storage().persistent().has(&GK::Ok(to.clone())) { panic!("recipient not approved"); }
        let fb: i128 = e.storage().persistent().get(&GK::Bal(from.clone())).unwrap_or(0);
        if fb < amount { panic!("insufficient"); }
        e.storage().persistent().set(&GK::Bal(from), &(fb - amount));
        let tb: i128 = e.storage().persistent().get(&GK::Bal(to.clone())).unwrap_or(0);
        e.storage().persistent().set(&GK::Bal(to), &(tb + amount));
    }
}

const T0: u64 = 1_800_000_000;
const HOUR: u64 = 3_600;
struct S { e: Env, d: DropsClient<'static>, id_c: Address, tok: GatedClient<'static>, tok_id: Address, sender: Address, key: SigningKey }

fn setup() -> S {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(T0);
    let id_c = e.register(Drops, ());
    let tok_id = e.register(Gated, ());
    let tok = GatedClient::new(&e, &tok_id);
    let sender = Address::generate(&e);
    tok.approve(&id_c); tok.approve(&sender);
    tok.mint(&sender, &1_000);
    S { d: DropsClient::new(&e, &id_c), id_c, tok, tok_id, sender, key: SigningKey::from_bytes(&[3; 32]), e }
}
fn pk(s: &S) -> BytesN<32> { BytesN::from_array(&s.e, &s.key.verifying_key().to_bytes()) }
fn sig(s: &S, k: &SigningKey, id: u32, who: &Address) -> BytesN<64> {
    let m: Bytes = s.d.claim_message(&id, who);
    let mut b = std::vec![0u8; m.len() as usize]; m.copy_into_slice(&mut b);
    BytesN::from_array(&s.e, &k.sign(&b).to_bytes())
}
fn friend(s: &S) -> Address { let a = Address::generate(&s.e); s.tok.approve(&a); a }
fn err(x: Error) -> soroban_sdk::Error { soroban_sdk::Error::from_contract_error(x as u32) }
fn mk(s: &S, per: i128, slots: u32) -> u32 { s.d.create(&s.sender, &s.tok_id, &per, &slots, &pk(s), &(T0 + 7 * 24 * HOUR), &String::from_str(&s.e, "for the team")) }

#[test]
fn each_wallet_claims_one_share_once() {
    let s = setup();
    let id = mk(&s, 10, 3);
    assert_eq!(s.tok.balance(&s.id_c), 30);
    let (a, b) = (friend(&s), friend(&s));
    assert_eq!(s.d.claim(&id, &a, &sig(&s, &s.key, id, &a)), 10);
    assert_eq!(s.tok.balance(&a), 10);
    assert_eq!(s.d.try_claim(&id, &a, &sig(&s, &s.key, id, &a)), Err(Ok(err(Error::AlreadyClaimed))));
    s.d.claim(&id, &b, &sig(&s, &s.key, id, &b));
    let g = s.d.get(&id);
    assert_eq!((g.claimed, g.status), (2, Status::Open));
    assert!(s.d.has_claimed(&id, &a));
}

#[test]
fn last_claim_finishes_the_drop() {
    let s = setup();
    let id = mk(&s, 5, 2);
    for _ in 0..2 { let f = friend(&s); s.d.claim(&id, &f, &sig(&s, &s.key, id, &f)); }
    assert_eq!(s.d.get(&id).status, Status::Done);
    let f = friend(&s);
    assert_eq!(s.d.try_claim(&id, &f, &sig(&s, &s.key, id, &f)), Err(Ok(err(Error::NotOpen))));
    assert_eq!(s.tok.balance(&s.id_c), 0);
}

#[test]
fn stock_rules_refuse_a_recipient_and_nothing_moves() {
    let s = setup();
    let id = mk(&s, 10, 3);
    let stranger = Address::generate(&s.e); // not approved by the issuer
    assert!(s.d.try_claim(&id, &stranger, &sig(&s, &s.key, id, &stranger)).is_err());
    assert_eq!(s.d.get(&id).claimed, 0);
    assert_eq!(s.tok.balance(&s.id_c), 30);
    assert!(!s.d.has_claimed(&id, &stranger));
}

#[test]
fn signatures_are_bound_to_the_recipient_and_the_key() {
    let s = setup();
    let id = mk(&s, 10, 3);
    let (a, b) = (friend(&s), friend(&s));
    assert!(s.d.try_claim(&id, &b, &sig(&s, &s.key, id, &a)).is_err(), "a's signature used by b");
    assert!(s.d.try_claim(&id, &a, &sig(&s, &SigningKey::from_bytes(&[9; 32]), id, &a)).is_err(), "wrong key");
}

#[test]
fn sender_closes_and_gets_the_rest_back() {
    let s = setup();
    let id = mk(&s, 10, 4);
    let a = friend(&s);
    s.d.claim(&id, &a, &sig(&s, &s.key, id, &a));
    s.d.close(&id);
    assert_eq!(s.tok.balance(&s.sender), 1_000 - 10);
    assert_eq!(s.d.get(&id).status, Status::Closed);
    let b = friend(&s);
    assert_eq!(s.d.try_claim(&id, &b, &sig(&s, &s.key, id, &b)), Err(Ok(err(Error::NotOpen))));
}

#[test]
fn after_expiry_anyone_refunds_to_the_sender_and_claims_stop() {
    let s = setup();
    let id = mk(&s, 10, 3);
    assert_eq!(s.d.try_refund(&id), Err(Ok(err(Error::NotExpired))));
    s.e.ledger().set_timestamp(T0 + 7 * 24 * HOUR);
    let a = friend(&s);
    assert_eq!(s.d.try_claim(&id, &a, &sig(&s, &s.key, id, &a)), Err(Ok(err(Error::Expired))));
    s.d.refund(&id);
    assert_eq!(s.tok.balance(&s.sender), 1_000);
    assert_eq!(s.d.get(&id).status, Status::Refunded);
}

#[test]
fn bad_inputs_are_refused() {
    let s = setup();
    let exp = T0 + 2 * HOUR;
    let n = String::from_str(&s.e, "");
    assert_eq!(s.d.try_create(&s.sender, &s.tok_id, &10, &1, &pk(&s), &exp, &n), Err(Ok(err(Error::BadSlots))));
    assert_eq!(s.d.try_create(&s.sender, &s.tok_id, &10, &501, &pk(&s), &exp, &n), Err(Ok(err(Error::BadSlots))));
    assert_eq!(s.d.try_create(&s.sender, &s.tok_id, &0, &2, &pk(&s), &exp, &n), Err(Ok(err(Error::BadAmount))));
    assert_eq!(s.d.try_create(&s.sender, &s.tok_id, &10, &2, &pk(&s), &(T0 + 60), &n), Err(Ok(err(Error::BadExpiry))));
    mk(&s, 10, 2);
    assert_eq!(s.d.try_create(&s.sender, &s.tok_id, &10, &2, &pk(&s), &exp, &n), Err(Ok(err(Error::KeyAlreadyUsed))));
}

#[test]
fn only_the_sender_can_close() {
    let e = Env::default();
    e.ledger().set_timestamp(T0);
    let id_c = e.register(Drops, ());
    let tok_id = e.register(Gated, ());
    let tok = GatedClient::new(&e, &tok_id);
    let sender = Address::generate(&e);
    tok.approve(&id_c);
    tok.mint(&sender, &100);
    let d = DropsClient::new(&e, &id_c);
    e.mock_all_auths();
    let id = d.create(&sender, &tok_id, &10, &2, &BytesN::from_array(&e, &[1; 32]), &(T0 + 2 * HOUR), &String::from_str(&e, ""));
    let e2 = e.clone();
    e2.set_auths(&[]);
    assert!(d.try_close(&id).is_err());
}
