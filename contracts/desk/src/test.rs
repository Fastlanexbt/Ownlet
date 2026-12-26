#![cfg(test)]
extern crate std;

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use ownlet_vault::{Status, Vault, VaultClient as RealVault};
use ownlet_drops::{Drops, DropsClient as RealDrops, Status as DropStatus};
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Bytes, BytesN, Env, String,
};

// A minimal regulated token: transfers panic unless the recipient is approved by the "issuer".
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

const T0: u64 = 1_800_000_000;
const U: i128 = 10_000_000;

struct S {
    e: Env,
    desk: DeskClient<'static>,
    desk_id: Address,
    vault: RealVault<'static>,
    vault_id: Address,
    drops: RealDrops<'static>,
    drops_id: Address,
    usdc: TokenClient<'static>,
    nvda: GatedClient<'static>,
    nvda_id: Address,
    aapl_id: Address,
    buyer: Address,
    treasury: Address,
    admin: Address,
    qk: SigningKey,
}

fn setup() -> S {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(T0);
    let admin = Address::generate(&e);
    let treasury = Address::generate(&e);
    let buyer = Address::generate(&e);
    let usdc_sac = e.register_stellar_asset_contract_v2(Address::generate(&e));
    let usdc_id = usdc_sac.address();
    StellarAssetClient::new(&e, &usdc_id).mint(&buyer, &(500 * U));
    let vault_id = e.register(Vault, ());
    let drops_id = e.register(Drops, ());
    let qk = SigningKey::from_bytes(&[7; 32]);
    let desk_id = e.register(
        Desk,
        (admin.clone(), usdc_id.clone(), vault_id.clone(), drops_id.clone(), treasury.clone(), BytesN::from_array(&e, &qk.verifying_key().to_bytes())),
    );
    let nvda_id = e.register(Gated, ());
    let aapl_id = e.register(Gated, ());
    for t in [&nvda_id, &aapl_id] {
        let g = GatedClient::new(&e, t);
        for who in [&desk_id, &vault_id, &drops_id, &buyer] {
            g.approve(who);
        }
        g.mint(&desk_id, &(100 * U));
    }
    let desk = DeskClient::new(&e, &desk_id);
    desk.list_stock(&nvda_id);
    desk.list_stock(&aapl_id);
    S {
        desk,
        desk_id,
        vault: RealVault::new(&e, &vault_id),
        vault_id,
        drops: RealDrops::new(&e, &drops_id),
        drops_id,
        usdc: TokenClient::new(&e, &usdc_id),
        nvda: GatedClient::new(&e, &nvda_id),
        nvda_id,
        aapl_id,
        buyer,
        treasury,
        admin,
        qk,
        e,
    }
}

fn sign(s: &S, k: &SigningKey, desk: &DeskClient, stock: &Address, price: i128, until: u64) -> BytesN<64> {
    let m: Bytes = desk.quote_message(stock, &price, &until);
    let mut buf = std::vec![0u8; m.len() as usize];
    m.copy_into_slice(&mut buf);
    BytesN::from_array(&s.e, &k.sign(&buf).to_bytes())
}
fn link(e: &Env, seed: u8) -> BytesN<32> {
    BytesN::from_array(e, &SigningKey::from_bytes(&[seed; 32]).verifying_key().to_bytes())
}
fn err(x: Error) -> soroban_sdk::Error {
    soroban_sdk::Error::from_contract_error(x as u32)
}
const PRICE: i128 = 140 * U; // $140.00 per share

#[test]
fn buy_gift_takes_usdc_and_locks_shares_with_buyer_as_sender() {
    let s = setup();
    let until = T0 + 120;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    let id = s.desk.buy_gift(&s.buyer, &s.nvda_id, &(25 * U), &PRICE, &until, &sig, &link(&s.e, 1), &(T0 + 7 * 86_400), &String::from_str(&s.e, "hi"));
    let shares = 25 * U * U / PRICE; // 0.1785714 shares
    assert_eq!(shares, 1_785_714);
    assert_eq!(s.usdc.balance(&s.buyer), 475 * U);
    assert_eq!(s.usdc.balance(&s.treasury), 25 * U);
    assert_eq!(s.usdc.balance(&s.desk_id), 0, "desk never holds USDC");
    assert_eq!(s.nvda.balance(&s.vault_id), shares);
    assert_eq!(s.nvda.balance(&s.buyer), 0);
    assert_eq!(s.desk.inventory(&s.nvda_id), 100 * U - shares);
    let g = s.vault.get(&id);
    assert_eq!(g.sender, s.buyer);
    assert_eq!(g.amount, shares);
    assert_eq!(g.token, s.nvda_id);
    let st = s.desk.stats();
    assert_eq!((st.purchases, st.gifts, st.sends, st.usdc_in), (1, 1, 0, 25 * U));
}

#[test]
fn unclaimed_bought_gift_returns_shares_to_buyer() {
    let s = setup();
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    let id = s.desk.buy_gift(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &until, &sig, &link(&s.e, 2), &(T0 + 3_600), &String::from_str(&s.e, ""));
    s.e.ledger().set_timestamp(T0 + 3_601);
    s.vault.refund(&id);
    assert_eq!(s.nvda.balance(&s.buyer), 10 * U * U / PRICE);
    assert_eq!(s.vault.get(&id).status, Status::Refunded);
}

#[test]
fn buy_send_delivers_to_an_approved_address() {
    let s = setup();
    let friend = Address::generate(&s.e);
    s.nvda.approve(&friend);
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    let got = s.desk.buy_send(&s.buyer, &s.nvda_id, &(50 * U), &PRICE, &until, &sig, &friend);
    assert_eq!(s.nvda.balance(&friend), got);
    assert_eq!(s.usdc.balance(&s.treasury), 50 * U);
}

#[test]
fn rules_refusing_the_recipient_revert_everything() {
    let s = setup();
    let stranger = Address::generate(&s.e); // not approved by the issuer
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    let r = s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(50 * U), &PRICE, &until, &sig, &stranger);
    assert!(r.is_err());
    assert_eq!(s.usdc.balance(&s.buyer), 500 * U, "no USDC moved");
    assert_eq!(s.desk.inventory(&s.nvda_id), 100 * U);
}

#[test]
fn quote_signed_by_another_key_is_refused() {
    let s = setup();
    let until = T0 + 60;
    let fake = SigningKey::from_bytes(&[9; 32]);
    let sig = sign(&s, &fake, &s.desk, &s.nvda_id, 1, until); // "1 share for a fraction of a cent"
    assert!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &1, &until, &sig, &s.admin).is_err());
}

#[test]
fn quote_cannot_be_moved_to_another_stock_price_or_deadline() {
    let s = setup();
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    let f = Address::generate(&s.e);
    GatedClient::new(&s.e, &s.aapl_id).approve(&f);
    s.nvda.approve(&f);
    assert!(s.desk.try_buy_send(&s.buyer, &s.aapl_id, &(10 * U), &PRICE, &until, &sig, &f).is_err(), "other stock");
    assert!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &(PRICE / 2), &until, &sig, &f).is_err(), "other price");
    assert!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &(until + 30), &sig, &f).is_err(), "other deadline");
}

#[test]
fn quote_for_another_desk_is_refused() {
    let s = setup();
    let other_id = s.e.register(
        Desk,
        (s.admin.clone(), s.usdc.address.clone(), s.vault_id.clone(), s.drops_id.clone(), s.treasury.clone(), BytesN::from_array(&s.e, &s.qk.verifying_key().to_bytes())),
    );
    let other = DeskClient::new(&s.e, &other_id);
    let until = T0 + 60;
    let sig_for_other = sign(&s, &s.qk, &other, &s.nvda_id, PRICE, until);
    assert!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &until, &sig_for_other, &s.admin).is_err());
}

#[test]
fn expired_or_long_lived_quotes_are_refused() {
    let s = setup();
    let old = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, old);
    s.e.ledger().set_timestamp(T0 + 61);
    assert_eq!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &old, &sig, &s.admin), Err(Ok(err(Error::QuoteExpired))));
    let far = T0 + 61 + MAX_QUOTE_SECS + 1;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, far);
    assert_eq!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &far, &sig, &s.admin), Err(Ok(err(Error::QuoteTooLong))));
}

#[test]
fn unlisted_stock_and_bad_amounts_are_refused() {
    let s = setup();
    let other = s.e.register(Gated, ());
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &other, PRICE, until);
    assert_eq!(s.desk.try_buy_send(&s.buyer, &other, &(10 * U), &PRICE, &until, &sig, &s.admin), Err(Ok(err(Error::NotListed))));
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    for bad in [0, MIN_USDC - 1, MAX_USDC + 1, -5 * U] {
        assert_eq!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &bad, &PRICE, &until, &sig, &s.admin), Err(Ok(err(Error::BadAmount))));
    }
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, 0, until);
    assert_eq!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &0, &until, &sig, &s.admin), Err(Ok(err(Error::BadPrice))));
}

#[test]
fn cannot_buy_more_than_the_desk_holds() {
    let s = setup();
    let until = T0 + 60;
    let cheap = U / 10; // $0.10 a share: 100 USDC would need 1,000 shares
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, cheap, until);
    assert_eq!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(100 * U), &cheap, &until, &sig, &s.admin), Err(Ok(err(Error::SoldOut))));
}

#[test]
fn cannot_send_to_yourself_and_buyer_must_authorize() {
    let s = setup();
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    assert_eq!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &until, &sig, &s.buyer), Err(Ok(err(Error::SelfSend))));
    let f = Address::generate(&s.e);
    s.nvda.approve(&f);
    s.desk.buy_send(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &until, &sig, &f);
    let auths = s.e.auths();
    assert_eq!(auths[0].0, s.buyer, "the buyer's own approval covers the purchase");
}

#[test]
fn only_admin_lists_and_delisting_stops_sales() {
    let s = setup();
    s.desk.delist_stock(&s.nvda_id);
    assert_eq!(s.desk.stocks().len(), 1);
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    assert_eq!(s.desk.try_buy_send(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &until, &sig, &s.admin), Err(Ok(err(Error::NotListed))));
    assert_eq!(s.desk.try_list_stock(&s.aapl_id), Err(Ok(err(Error::AlreadyListed))));

    // Without mocked auth, a stranger cannot list a stock.
    let e2 = Env::default();
    let id = e2.register(Desk, (Address::generate(&e2), Address::generate(&e2), Address::generate(&e2), Address::generate(&e2), Address::generate(&e2), BytesN::from_array(&e2, &[1; 32])));
    assert!(DeskClient::new(&e2, &id).try_list_stock(&Address::generate(&e2)).is_err());
}

#[test]
fn buy_drop_splits_shares_evenly_and_keeps_the_remainder_with_the_buyer() {
    let s = setup();
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    let id = s.desk.buy_drop(&s.buyer, &s.nvda_id, &(30 * U), &PRICE, &until, &sig, &7, &link(&s.e, 5), &(T0 + 86_400), &String::from_str(&s.e, "team"));
    let shares = 30 * U * U / PRICE; // 2,142,857
    let per = shares / 7; // 306,122
    let d = s.drops.get(&id);
    assert_eq!((d.per_claim, d.slots, d.status, d.sender.clone()), (per, 7, DropStatus::Open, s.buyer.clone()));
    assert_eq!(s.nvda.balance(&s.drops_id), per * 7);
    assert_eq!(s.nvda.balance(&s.buyer), shares - per * 7, "the remainder stays with the buyer");
    assert_eq!(s.usdc.balance(&s.treasury), 30 * U);
    assert_eq!(s.desk.stats().drops, 1);
}

#[test]
fn buy_drop_needs_at_least_one_usdc_per_person() {
    let s = setup();
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    assert_eq!(s.desk.try_buy_drop(&s.buyer, &s.nvda_id, &(5 * U), &PRICE, &until, &sig, &6, &link(&s.e, 6), &(T0 + 86_400), &String::from_str(&s.e, "")), Err(Ok(err(Error::PerPersonTooSmall))));
    assert_eq!(s.usdc.balance(&s.buyer), 500 * U, "no USDC moved");
}

#[test]
fn buy_drop_bad_group_size_reverts_the_payment() {
    let s = setup();
    let until = T0 + 60;
    let sig = sign(&s, &s.qk, &s.desk, &s.nvda_id, PRICE, until);
    assert!(s.desk.try_buy_drop(&s.buyer, &s.nvda_id, &(10 * U), &PRICE, &until, &sig, &1, &link(&s.e, 7), &(T0 + 86_400), &String::from_str(&s.e, "")).is_err());
    assert_eq!(s.usdc.balance(&s.buyer), 500 * U);
    assert_eq!(s.desk.inventory(&s.nvda_id), 100 * U);
}
