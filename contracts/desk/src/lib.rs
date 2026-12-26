#![no_std]
#![allow(clippy::needless_borrows_for_generic_args)]
//! # Ownlet stock desk
//!
//! The issuer's desk sells listed stock tokens for USDC on Stellar, at a price the issuer has
//! signed in the last few minutes, and delivers them in the same transaction:
//!
//! * [`Desk::buy_gift`]: the shares go into the Ownlet gift vault behind a one-time link key, with
//!   the buyer as the gift's sender, so an unclaimed gift goes back to the buyer.
//! * [`Desk::buy_send`]: the shares go straight to a Stellar address.
//! * [`Desk::buy_drop`]: the shares are split evenly into a group gift (one link, 2 to 500 people,
//!   one claim per wallet) in the Ownlet drops contract; any remainder too small to split stays
//!   with the buyer.
//!
//! Every delivery is an ordinary transfer of the regulated stock token, so the issuer's own rules
//! (verified holder, allowed country) still decide who may receive it. If the rules refuse, the
//! whole transaction reverts and no USDC moves.
//!
//! The desk never holds a buyer's USDC: it goes straight from the buyer to the issuer's treasury.
//! A quote is signed over the desk, the stock, the price and a deadline at most 5 minutes away, so
//! it cannot be reused for another stock, another desk or after it lapses.
//!
//! Admin powers (the issuer): list or delist a stock, rotate the quote key, change the treasury.
//! The admin cannot move a buyer's USDC or anyone's shares.
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, token, xdr::ToXdr, Address, Bytes, BytesN, Env, String, Vec,
};

const DOMAIN: &[u8] = b"ownlet-quote-v1";
/// A quote may be valid for at most this long.
pub const MAX_QUOTE_SECS: u64 = 300;
/// USDC has 7 decimals on Stellar, and so do the stock tokens.
const UNIT: i128 = 10_000_000;
/// Smallest and largest purchase, in USDC base units.
pub const MIN_USDC: i128 = UNIT; // 1 USDC
pub const MAX_USDC: i128 = 1_000 * UNIT; // 1,000 USDC
const MAX_STOCKS: u32 = 20;

#[contractclient(name = "VaultClient")]
pub trait VaultApi {
    fn create(
        e: Env,
        sender: Address,
        token: Address,
        amount: i128,
        claim_key: BytesN<32>,
        expires_at: u64,
        note: String,
    ) -> u32;
}

#[contractclient(name = "DropsClient")]
pub trait DropsApi {
    #[allow(clippy::too_many_arguments)]
    fn create(
        e: Env,
        sender: Address,
        token: Address,
        per_claim: i128,
        slots: u32,
        claim_key: BytesN<32>,
        expires_at: u64,
        note: String,
    ) -> u32;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub usdc: Address,
    pub vault: Address,
    pub drops: Address,
    pub treasury: Address,
    pub quote_key: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Stats {
    pub purchases: u32,
    pub gifts: u32,
    pub sends: u32,
    pub drops: u32,
    pub usdc_in: i128,
}

#[contracttype]
enum Key {
    Config,
    Stocks,
    Stats,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotListed = 1,
    QuoteExpired = 2,
    QuoteTooLong = 3,
    BadPrice = 4,
    BadAmount = 5,
    TooSmall = 6,
    SoldOut = 7,
    AlreadyListed = 8,
    TooManyStocks = 9,
    SelfSend = 10,
    PerPersonTooSmall = 11,
}

#[contractevent(topics = ["desk", "bought"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Bought {
    #[topic]
    pub buyer: Address,
    #[topic]
    pub stock: Address,
    pub usdc: i128,
    pub shares: i128,
    pub price: i128,
    /// Gift id in the vault, when bought as a gift.
    pub gift: Option<u32>,
    /// Drop id in the drops contract, when bought as a group gift.
    pub drop: Option<u32>,
    /// Recipient, when sent straight to an address.
    pub to: Option<Address>,
}

#[contract]
pub struct Desk;

fn cfg(e: &Env) -> Config {
    e.storage().instance().get(&Key::Config).unwrap()
}

fn stocks_of(e: &Env) -> Vec<Address> {
    e.storage().instance().get(&Key::Stocks).unwrap_or(Vec::new(e))
}

/// Shares (7 decimals) that `usdc` (7 decimals) buys at `price` USDC per whole share.
pub fn shares_for(usdc: i128, price: i128) -> i128 {
    usdc * UNIT / price
}

#[contractimpl]
impl Desk {
    pub fn __constructor(
        e: Env,
        admin: Address,
        usdc: Address,
        vault: Address,
        drops: Address,
        treasury: Address,
        quote_key: BytesN<32>,
    ) {
        e.storage().instance().set(&Key::Config, &Config { admin, usdc, vault, drops, treasury, quote_key });
    }

    // ---- admin -------------------------------------------------------------------------------
    pub fn list_stock(e: Env, stock: Address) {
        cfg(&e).admin.require_auth();
        let mut s = stocks_of(&e);
        if s.contains(&stock) {
            panic_with_error!(&e, Error::AlreadyListed);
        }
        if s.len() >= MAX_STOCKS {
            panic_with_error!(&e, Error::TooManyStocks);
        }
        s.push_back(stock);
        e.storage().instance().set(&Key::Stocks, &s);
    }

    pub fn delist_stock(e: Env, stock: Address) {
        cfg(&e).admin.require_auth();
        let s = stocks_of(&e);
        let i = s.first_index_of(&stock).unwrap_or_else(|| panic_with_error!(&e, Error::NotListed));
        let mut s = s;
        s.remove(i);
        e.storage().instance().set(&Key::Stocks, &s);
    }

    pub fn set_quote_key(e: Env, quote_key: BytesN<32>) {
        let mut c = cfg(&e);
        c.admin.require_auth();
        c.quote_key = quote_key;
        e.storage().instance().set(&Key::Config, &c);
    }

    pub fn set_treasury(e: Env, treasury: Address) {
        let mut c = cfg(&e);
        c.admin.require_auth();
        c.treasury = treasury;
        e.storage().instance().set(&Key::Config, &c);
    }

    // ---- views -------------------------------------------------------------------------------
    pub fn config(e: Env) -> Config {
        cfg(&e)
    }
    pub fn stocks(e: Env) -> Vec<Address> {
        stocks_of(&e)
    }
    pub fn stats(e: Env) -> Stats {
        e.storage().instance().get(&Key::Stats).unwrap_or_default()
    }
    /// Shares left to sell of `stock`.
    pub fn inventory(e: Env, stock: Address) -> i128 {
        token::Client::new(&e, &stock).balance(&e.current_contract_address())
    }

    /// The exact bytes the issuer's quote key signs for a price.
    pub fn quote_message(e: Env, stock: Address, price: i128, valid_until: u64) -> Bytes {
        let mut m = Bytes::from_slice(&e, DOMAIN);
        m.append(&e.current_contract_address().to_xdr(&e));
        m.append(&stock.to_xdr(&e));
        m.extend_from_array(&price.to_be_bytes());
        m.extend_from_array(&valid_until.to_be_bytes());
        m
    }

    // ---- buying ------------------------------------------------------------------------------
    /// Pay `usdc` and put the shares it buys into a gift in the vault. Returns the gift id.
    #[allow(clippy::too_many_arguments)]
    pub fn buy_gift(
        e: Env,
        buyer: Address,
        stock: Address,
        usdc: i128,
        price: i128,
        valid_until: u64,
        signature: BytesN<64>,
        claim_key: BytesN<32>,
        expires_at: u64,
        note: String,
    ) -> u32 {
        buyer.require_auth();
        let c = cfg(&e);
        let shares = Self::settle(&e, &c, &buyer, &stock, usdc, price, valid_until, &signature, &buyer);
        // The shares are now in the buyer's wallet; the vault pulls them with the buyer's approval
        // and records the buyer as sender, so refunds go back to them.
        let id = VaultClient::new(&e, &c.vault).create(&buyer, &stock, &shares, &claim_key, &expires_at, &note);
        Self::record(&e, |s| s.gifts += 1, usdc);
        Bought { buyer, stock, usdc, shares, price, gift: Some(id), drop: None, to: None }.publish(&e);
        id
    }

    /// Pay `usdc` and send the shares it buys straight to `to`. Returns the shares sent.
    #[allow(clippy::too_many_arguments)]
    pub fn buy_send(
        e: Env,
        buyer: Address,
        stock: Address,
        usdc: i128,
        price: i128,
        valid_until: u64,
        signature: BytesN<64>,
        to: Address,
    ) -> i128 {
        buyer.require_auth();
        if to == buyer {
            panic_with_error!(&e, Error::SelfSend);
        }
        let c = cfg(&e);
        let shares = Self::settle(&e, &c, &buyer, &stock, usdc, price, valid_until, &signature, &to);
        Self::record(&e, |s| s.sends += 1, usdc);
        Bought { buyer, stock, usdc, shares, price, gift: None, drop: None, to: Some(to) }.publish(&e);
        shares
    }

    /// Pay `usdc` and split the shares it buys into a group gift for `slots` people (2 to 500),
    /// each claiming once with the same link. At least 1 USDC per person. Returns the drop id.
    #[allow(clippy::too_many_arguments)]
    pub fn buy_drop(
        e: Env,
        buyer: Address,
        stock: Address,
        usdc: i128,
        price: i128,
        valid_until: u64,
        signature: BytesN<64>,
        slots: u32,
        claim_key: BytesN<32>,
        expires_at: u64,
        note: String,
    ) -> u32 {
        buyer.require_auth();
        if slots == 0 || usdc < MIN_USDC * slots as i128 {
            panic_with_error!(&e, Error::PerPersonTooSmall);
        }
        let c = cfg(&e);
        let shares = Self::settle(&e, &c, &buyer, &stock, usdc, price, valid_until, &signature, &buyer);
        let per = shares / slots as i128;
        if per <= 0 {
            panic_with_error!(&e, Error::TooSmall);
        }
        let id = DropsClient::new(&e, &c.drops).create(&buyer, &stock, &per, &slots, &claim_key, &expires_at, &note);
        Self::record(&e, |s| s.drops += 1, usdc);
        Bought { buyer, stock, usdc, shares, price, gift: None, drop: Some(id), to: None }.publish(&e);
        id
    }
}

impl Desk {
    /// Check the quote, take the USDC to the treasury, deliver the shares to `deliver_to`.
    #[allow(clippy::too_many_arguments)]
    fn settle(
        e: &Env,
        c: &Config,
        buyer: &Address,
        stock: &Address,
        usdc: i128,
        price: i128,
        valid_until: u64,
        signature: &BytesN<64>,
        deliver_to: &Address,
    ) -> i128 {
        if !stocks_of(e).contains(stock) {
            panic_with_error!(e, Error::NotListed);
        }
        if price <= 0 {
            panic_with_error!(e, Error::BadPrice);
        }
        if !(MIN_USDC..=MAX_USDC).contains(&usdc) {
            panic_with_error!(e, Error::BadAmount);
        }
        let now = e.ledger().timestamp();
        if valid_until < now {
            panic_with_error!(e, Error::QuoteExpired);
        }
        if valid_until > now + MAX_QUOTE_SECS {
            panic_with_error!(e, Error::QuoteTooLong);
        }
        let msg = Self::quote_message(e.clone(), stock.clone(), price, valid_until);
        e.crypto().ed25519_verify(&c.quote_key, &msg, signature);

        let shares = shares_for(usdc, price);
        if shares <= 0 {
            panic_with_error!(e, Error::TooSmall);
        }
        let st = token::Client::new(e, stock);
        let me = e.current_contract_address();
        if st.balance(&me) < shares {
            panic_with_error!(e, Error::SoldOut);
        }
        token::Client::new(e, &c.usdc).transfer(buyer, &c.treasury, &usdc);
        st.transfer(&me, deliver_to, &shares);
        shares
    }

    fn record(e: &Env, f: impl FnOnce(&mut Stats), usdc: i128) {
        let mut s: Stats = e.storage().instance().get(&Key::Stats).unwrap_or_default();
        s.purchases += 1;
        s.usdc_in += usdc;
        f(&mut s);
        e.storage().instance().set(&Key::Stats, &s);
    }
}

#[cfg(test)]
mod test;
