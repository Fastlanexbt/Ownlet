#![cfg(test)]
extern crate std;

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{storage::Persistent as _, Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    Address, Bytes, BytesN, Env, IntoVal, String,
};

// ---------------------------------------------------------------------------------------------
// A minimal stand-in for a regulated token: transfers panic unless the recipient is approved.
// (The live build uses OpenZeppelin's RWA token; this keeps the unit tests self-contained.)
// ---------------------------------------------------------------------------------------------
#[contracttype]
enum GK {
    Bal(Address),
    Ok(Address),
}
#[contract]
pub struct Gated;
#[contractimpl]
impl Gated {
    pub fn approve(e: Env, who: Address) {
        e.storage().persistent().set(&GK::Ok(who), &true);
    }
    pub fn revoke(e: Env, who: Address) {
        e.storage().persistent().remove(&GK::Ok(who));
    }
    pub fn mint(e: Env, to: Address, amount: i128) {
        let b: i128 = e.storage().persistent().get(&GK::Bal(to.clone())).unwrap_or(0);
        e.storage().persistent().set(&GK::Bal(to), &(b + amount));
    }
    pub fn balance(e: Env, id: Address) -> i128 {
        e.storage().persistent().get(&GK::Bal(id)).unwrap_or(0)
    }
    pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        if !e.storage().persistent().has(&GK::Ok(to.clone())) {
            panic!("recipient not approved");
        }
        let fb: i128 = e.storage().persistent().get(&GK::Bal(from.clone())).unwrap_or(0);
        if fb < amount {
            panic!("insufficient");
        }
        e.storage().persistent().set(&GK::Bal(from), &(fb - amount));
        let tb: i128 = e.storage().persistent().get(&GK::Bal(to.clone())).unwrap_or(0);
        e.storage().persistent().set(&GK::Bal(to), &(tb + amount));
    }
}

fn ce(x: Error) -> soroban_sdk::Error {
    soroban_sdk::Error::from_contract_error(x as u32)
}

const HOUR: u64 = 3_600;
const T0: u64 = 1_800_000_000;

struct Setup {
    e: Env,
    vault: VaultClient<'static>,
    vault_id: Address,
    token: Address,
    sender: Address,
}

fn link(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}
fn pubkey(e: &Env, k: &SigningKey) -> BytesN<32> {
    BytesN::from_array(e, &k.verifying_key().to_bytes())
}
fn sign(e: &Env, k: &SigningKey, msg: &Bytes) -> BytesN<64> {
    let mut buf = std::vec![0u8; msg.len() as usize];
    msg.copy_into_slice(&mut buf);
    BytesN::from_array(e, &k.sign(&buf).to_bytes())
}
fn note(e: &Env, s: &str) -> String {
    String::from_str(e, s)
}

fn setup() -> Setup {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(T0);
    let vault_id = e.register(Vault, ());
    let vault = VaultClient::new(&e, &vault_id);
    let issuer = Address::generate(&e);
    let sac = e.register_stellar_asset_contract_v2(issuer);
    let token = sac.address();
    let sender = Address::generate(&e);
    StellarAssetClient::new(&e, &token).mint(&sender, &1_000);
    Setup { e, vault, vault_id, token, sender }
}

fn gift(s: &Setup, amount: i128, key: &SigningKey) -> u32 {
    s.vault.create(&s.sender, &s.token, &amount, &pubkey(&s.e, key), &(T0 + 24 * HOUR), &note(&s.e, "happy birthday"))
}

fn bal(s: &Setup, who: &Address) -> i128 {
    TokenClient::new(&s.e, &s.token).balance(who)
}

#[test]
fn create_and_claim() {
    let s = setup();
    let k = link(1);
    let id = gift(&s, 100, &k);
    assert_eq!(id, 0);
    assert_eq!(bal(&s, &s.vault_id), 100);
    assert_eq!(s.vault.id_for_key(&pubkey(&s.e, &k)), 0);
    assert_eq!(s.vault.gifts_of(&s.sender).len(), 1);

    let r = Address::generate(&s.e);
    let sig = sign(&s.e, &k, &s.vault.claim_message(&id, &r));
    s.vault.claim(&id, &r, &sig);
    assert_eq!(bal(&s, &r), 100);
    assert_eq!(bal(&s, &s.vault_id), 0);
    let g = s.vault.get(&id);
    assert_eq!(g.status, Status::Claimed);
    assert_eq!(g.recipient, Some(r));
    assert_eq!(s.vault.stats(), Stats { created: 1, claimed: 1, refunded: 0, cancelled: 0 });
}

#[test]
fn claim_needs_recipient_auth() {
    let s = setup();
    let k = link(2);
    let id = gift(&s, 10, &k);
    let r = Address::generate(&s.e);
    let sig = sign(&s.e, &k, &s.vault.claim_message(&id, &r));
    s.e.set_auths(&[]);
    assert!(s.vault.try_claim(&id, &r, &sig).is_err());
    // Recipient authorizes: works.
    s.vault
        .mock_auths(&[MockAuth {
            address: &r,
            invoke: &MockAuthInvoke {
                contract: &s.vault_id,
                fn_name: "claim",
                args: (id, r.clone(), sig.clone()).into_val(&s.e),
                sub_invokes: &[],
            },
        }])
        .claim(&id, &r, &sig);
    assert_eq!(bal(&s, &r), 10);
}

#[test]
fn wrong_link_key_refused() {
    let s = setup();
    let id = gift(&s, 10, &link(3));
    let r = Address::generate(&s.e);
    let sig = sign(&s.e, &link(99), &s.vault.claim_message(&id, &r));
    assert!(s.vault.try_claim(&id, &r, &sig).is_err());
    assert_eq!(s.vault.get(&id).status, Status::Open);
}

#[test]
fn signature_cannot_be_reused_for_another_wallet() {
    let s = setup();
    let k = link(4);
    let id = gift(&s, 10, &k);
    let alice = Address::generate(&s.e);
    let mallory = Address::generate(&s.e);
    let sig_for_alice = sign(&s.e, &k, &s.vault.claim_message(&id, &alice));
    assert!(s.vault.try_claim(&id, &mallory, &sig_for_alice).is_err());
    s.vault.claim(&id, &alice, &sig_for_alice);
    assert_eq!(bal(&s, &alice), 10);
}

#[test]
fn signature_cannot_be_reused_for_another_gift_or_vault() {
    let s = setup();
    let k = link(5);
    let id0 = gift(&s, 10, &k);
    let k2 = link(6);
    let id1 = gift(&s, 10, &k2);
    let r = Address::generate(&s.e);
    // Signed for gift 0, presented for gift 1 (even if both used the same key, the id is bound).
    let sig0 = sign(&s.e, &k, &s.vault.claim_message(&id0, &r));
    assert!(s.vault.try_claim(&id1, &r, &sig0).is_err());

    // A second vault with a gift under the same link key: the vault address is in the message.
    let v2_id = s.e.register(Vault, ());
    let v2 = VaultClient::new(&s.e, &v2_id);
    let id_v2 = v2.create(&s.sender, &s.token, &10, &pubkey(&s.e, &k), &(T0 + HOUR * 2), &note(&s.e, ""));
    assert_eq!(id_v2, id0);
    assert!(v2.try_claim(&id_v2, &r, &sig0).is_err());
}

#[test]
fn double_claim_refused() {
    let s = setup();
    let k = link(7);
    let id = gift(&s, 10, &k);
    let r = Address::generate(&s.e);
    let sig = sign(&s.e, &k, &s.vault.claim_message(&id, &r));
    s.vault.claim(&id, &r, &sig);
    assert_eq!(s.vault.try_claim(&id, &r, &sig), Err(Ok(ce(Error::NotOpen))));
}

#[test]
fn expiry_refund_and_cancel_rules() {
    let s = setup();
    let k = link(8);
    let id = gift(&s, 40, &k);
    let r = Address::generate(&s.e);
    let sig = sign(&s.e, &k, &s.vault.claim_message(&id, &r));

    assert_eq!(s.vault.try_refund(&id), Err(Ok(ce(Error::NotExpired))));
    s.e.ledger().set_timestamp(T0 + 24 * HOUR);
    assert_eq!(s.vault.try_claim(&id, &r, &sig), Err(Ok(ce(Error::Expired))));

    // Anyone may trigger the refund: no authorization is requested.
    s.e.set_auths(&[]);
    s.vault.refund(&id);
    assert!(s.e.auths().is_empty());
    assert_eq!(bal(&s, &s.sender), 1_000);
    assert_eq!(s.vault.get(&id).status, Status::Refunded);
    assert_eq!(s.vault.try_refund(&id), Err(Ok(ce(Error::NotOpen))));
    s.e.mock_all_auths();
    assert_eq!(s.vault.try_cancel(&id), Err(Ok(ce(Error::NotOpen))));
}

#[test]
fn only_sender_can_cancel() {
    let s = setup();
    let id = gift(&s, 25, &link(9));
    let stranger = Address::generate(&s.e);
    let r = s.vault.mock_auths(&[MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke { contract: &s.vault_id, fn_name: "cancel", args: (id,).into_val(&s.e), sub_invokes: &[] },
    }]).try_cancel(&id);
    assert!(r.is_err());
    s.e.mock_all_auths();
    s.vault.cancel(&id);
    assert_eq!(bal(&s, &s.sender), 1_000);
    assert_eq!(s.vault.stats(), Stats { created: 1, claimed: 0, refunded: 0, cancelled: 1 });
}

#[test]
fn input_checks() {
    let s = setup();
    let k = link(10);
    let pk = pubkey(&s.e, &k);
    let ok_exp = T0 + 2 * HOUR;
    assert_eq!(s.vault.try_create(&s.sender, &s.token, &0, &pk, &ok_exp, &note(&s.e, "")), Err(Ok(ce(Error::BadAmount))));
    assert_eq!(s.vault.try_create(&s.sender, &s.token, &-5, &pk, &ok_exp, &note(&s.e, "")), Err(Ok(ce(Error::BadAmount))));
    assert_eq!(s.vault.try_create(&s.sender, &s.token, &1, &pk, &(T0 + 60), &note(&s.e, "")), Err(Ok(ce(Error::BadExpiry))));
    assert_eq!(s.vault.try_create(&s.sender, &s.token, &1, &pk, &(T0 + 91 * 86_400), &note(&s.e, "")), Err(Ok(ce(Error::BadExpiry))));
    let long = std::string::String::from_utf8(std::vec![b'a'; 281]).unwrap();
    assert_eq!(s.vault.try_create(&s.sender, &s.token, &1, &pk, &ok_exp, &note(&s.e, &long)), Err(Ok(ce(Error::NoteTooLong))));
    s.vault.create(&s.sender, &s.token, &1, &pk, &ok_exp, &note(&s.e, ""));
    assert_eq!(s.vault.try_create(&s.sender, &s.token, &1, &pk, &ok_exp, &note(&s.e, "")), Err(Ok(ce(Error::KeyAlreadyUsed))));
    assert!(s.vault.try_create(&s.sender, &s.token, &5_000, &pubkey(&s.e, &link(11)), &ok_exp, &note(&s.e, "")).is_err());
    assert_eq!(s.vault.count(), 1);
}

#[test]
fn create_needs_sender_auth() {
    let s = setup();
    s.e.set_auths(&[]);
    assert!(s.vault.try_create(&s.sender, &s.token, &1, &pubkey(&s.e, &link(12)), &(T0 + 2 * HOUR), &note(&s.e, "")).is_err());
    assert_eq!(s.vault.count(), 0);
}

#[test]
fn regulated_token_gift_waits_until_recipient_is_approved() {
    let s = setup();
    let gated = s.e.register(Gated, ());
    let g = GatedClient::new(&s.e, &gated);
    g.mint(&s.sender, &50);

    // Vault not approved by the issuer: the gift cannot even be created, nothing is recorded.
    let k = link(13);
    assert!(s.vault.try_create(&s.sender, &gated, &20, &pubkey(&s.e, &k), &(T0 + 2 * HOUR), &note(&s.e, "")).is_err());
    assert_eq!(s.vault.count(), 0);

    g.approve(&s.vault_id);
    let id = s.vault.create(&s.sender, &gated, &20, &pubkey(&s.e, &k), &(T0 + 2 * HOUR), &note(&s.e, ""));
    let r = Address::generate(&s.e);
    let sig = sign(&s.e, &k, &s.vault.claim_message(&id, &r));

    // Not approved yet: the claim reverts and the gift stays open with the tokens in the vault.
    assert!(s.vault.try_claim(&id, &r, &sig).is_err());
    assert_eq!(s.vault.get(&id).status, Status::Open);
    assert_eq!(g.balance(&s.vault_id), 20);
    assert_eq!(s.vault.stats().claimed, 0);

    // Approved: the same link now works.
    g.approve(&r);
    s.vault.claim(&id, &r, &sig);
    assert_eq!(g.balance(&r), 20);
    assert_eq!(g.balance(&s.vault_id), 0);
}

#[test]
fn refund_lands_even_if_recipient_never_qualifies() {
    let s = setup();
    let gated = s.e.register(Gated, ());
    let g = GatedClient::new(&s.e, &gated);
    g.mint(&s.sender, &5);
    g.approve(&s.vault_id);
    g.approve(&s.sender);
    let id = s.vault.create(&s.sender, &gated, &5, &pubkey(&s.e, &link(14)), &(T0 + 2 * HOUR), &note(&s.e, ""));
    s.e.ledger().set_timestamp(T0 + 3 * HOUR);
    s.vault.refund(&id);
    assert_eq!(g.balance(&s.sender), 5);
}

#[test]
fn gift_records_live_past_expiry() {
    let s = setup();
    s.e.ledger().set_sequence_number(1_000);
    let k = link(15);
    let long = T0 + 90 * 86_400;
    let id = s.vault.create(&s.sender, &s.token, &1, &pubkey(&s.e, &k), &long, &note(&s.e, ""));
    let need = (90 * 86_400 / 5) as u32 + 1;
    let ttl = |key: Key| s.e.as_contract(&s.vault_id, || s.e.storage().persistent().get_ttl(&key));
    for key in [Key::Gift(id), Key::ByKey(pubkey(&s.e, &k)), Key::BySender(s.sender.clone())] {
        assert!(ttl(key) >= need, "record would expire before the gift does");
    }
}
