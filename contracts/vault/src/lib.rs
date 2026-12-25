#![no_std]
// The token client takes the contract address by reference like every other argument.
#![allow(clippy::needless_borrows_for_generic_args)]
//! # Ownlet gift vault
//!
//! A sender locks tokens behind a one-time **link key** (an Ed25519 key that lives only in the
//! gift link). Whoever holds the link can release the gift to a wallet they control. The token's
//! own transfer rules still run on that release, so a regulated stock only lands with a holder the
//! issuer has approved, in a country the issuer allows. If the recipient is not allowed yet, the
//! claim reverts and the gift stays open until they are.
//!
//! * No admin, no upgrade: nobody, including Ownlet, can move, freeze or seize a gift.
//! * Unclaimed gifts never get lost: after expiry anyone can trigger the refund, and the tokens
//!   always go back to the sender. The sender can also cancel any time before a claim.
//! * A claim signature names the vault, the gift and the recipient, so it cannot be replayed for
//!   another wallet, another gift or another vault.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    xdr::ToXdr, Address, Bytes, BytesN, Env, String, Vec,
};

/// Ledgers per day at ~5 s per ledger.
const DAY: u32 = 17_280;
const MIN_LIFETIME_SECS: u64 = 3_600; // 1 hour
const MAX_LIFETIME_SECS: u64 = 90 * 86_400; // 90 days
const MAX_NOTE_BYTES: u32 = 280;
const MAX_GIFTS_PER_SENDER: u32 = 200;
const DOMAIN: &[u8] = b"ownlet-claim-v1";

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Open,
    Claimed,
    Refunded,
    Cancelled,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Gift {
    pub sender: Address,
    pub token: Address,
    pub amount: i128,
    pub claim_key: BytesN<32>,
    pub created_at: u64,
    pub expires_at: u64,
    pub note: String,
    pub status: Status,
    /// Recipient once claimed.
    pub recipient: Option<Address>,
    /// Ledger timestamp of the claim, refund or cancel.
    pub closed_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Stats {
    pub created: u32,
    pub claimed: u32,
    pub refunded: u32,
    pub cancelled: u32,
}

#[contracttype]
#[allow(clippy::enum_variant_names)] // ByKey = gift id by link key; renaming would change storage keys
enum Key {
    Next,
    Stats,
    Gift(u32),
    ByKey(BytesN<32>),
    BySender(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotFound = 1,
    NotOpen = 2,
    Expired = 3,
    NotExpired = 4,
    BadAmount = 5,
    BadExpiry = 6,
    NoteTooLong = 7,
    KeyAlreadyUsed = 8,
    TooManyGifts = 9,
}

#[contractevent(topics = ["gift", "created"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GiftCreated {
    #[topic]
    pub id: u32,
    #[topic]
    pub sender: Address,
    pub token: Address,
    pub amount: i128,
    pub expires_at: u64,
}

#[contractevent(topics = ["gift", "claimed"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GiftClaimed {
    #[topic]
    pub id: u32,
    #[topic]
    pub recipient: Address,
    pub amount: i128,
}

#[contractevent(topics = ["gift", "refunded"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GiftRefunded {
    #[topic]
    pub id: u32,
    #[topic]
    pub sender: Address,
    pub amount: i128,
}

#[contractevent(topics = ["gift", "cancelled"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GiftCancelled {
    #[topic]
    pub id: u32,
    #[topic]
    pub sender: Address,
    pub amount: i128,
}

#[contract]
pub struct Vault;

/// Seconds per ledger on Stellar (used to turn an expiry time into a storage lifetime).
const LEDGER_SECS: u64 = 5;
/// Gift records stay readable this long after expiry, so the refund can always run.
const AFTER_EXPIRY: u32 = DAY * 2;

/// Storage lifetime (in ledgers) a gift's records need: until expiry plus a margin.
/// New entries already live for the network's default lifetime (about 7 days on testnet);
/// `extend_ttl` only pays rent when that is shorter than what the gift needs.
fn lifetime_for(e: &Env, expires_at: u64) -> u32 {
    let secs = expires_at.saturating_sub(e.ledger().timestamp());
    let ledgers = secs / LEDGER_SECS + 1;
    let ledgers = if ledgers > u32::MAX as u64 { u32::MAX } else { ledgers as u32 };
    let need = ledgers.saturating_add(AFTER_EXPIRY);
    let max = e.storage().max_ttl();
    if need > max { max } else { need }
}

fn keep(e: &Env, k: &Key, ledgers: u32) {
    e.storage().persistent().extend_ttl(k, ledgers, ledgers);
}

fn load(e: &Env, id: u32) -> Gift {
    e.storage()
        .persistent()
        .get(&Key::Gift(id))
        .unwrap_or_else(|| panic_with_error!(e, Error::NotFound))
}

fn save(e: &Env, id: u32, g: &Gift) {
    e.storage().persistent().set(&Key::Gift(id), g);
}

fn stats_update(e: &Env, f: impl FnOnce(&mut Stats)) {
    let mut s: Stats = e.storage().instance().get(&Key::Stats).unwrap_or_default();
    f(&mut s);
    e.storage().instance().set(&Key::Stats, &s);
}

fn require_open(e: &Env, g: &Gift) {
    if g.status != Status::Open {
        panic_with_error!(e, Error::NotOpen);
    }
}

#[contractimpl]
impl Vault {
    /// Lock `amount` of `token` from `sender` as a gift that the holder of `claim_key` can release.
    /// Returns the gift id.
    pub fn create(
        e: Env,
        sender: Address,
        token: Address,
        amount: i128,
        claim_key: BytesN<32>,
        expires_at: u64,
        note: String,
    ) -> u32 {
        sender.require_auth();
        if amount <= 0 {
            panic_with_error!(&e, Error::BadAmount);
        }
        let now = e.ledger().timestamp();
        if expires_at < now + MIN_LIFETIME_SECS || expires_at > now + MAX_LIFETIME_SECS {
            panic_with_error!(&e, Error::BadExpiry);
        }
        if note.len() > MAX_NOTE_BYTES {
            panic_with_error!(&e, Error::NoteTooLong);
        }
        let key_slot = Key::ByKey(claim_key.clone());
        if e.storage().persistent().has(&key_slot) {
            panic_with_error!(&e, Error::KeyAlreadyUsed);
        }
        let sender_slot = Key::BySender(sender.clone());
        let mut mine: Vec<u32> = e.storage().persistent().get(&sender_slot).unwrap_or(Vec::new(&e));
        if mine.len() >= MAX_GIFTS_PER_SENDER {
            panic_with_error!(&e, Error::TooManyGifts);
        }

        // Pull the tokens first: if the token refuses (vault not approved by the issuer,
        // sender lacks free balance, ...) nothing is recorded.
        token::Client::new(&e, &token).transfer(&sender, &e.current_contract_address(), &amount);

        let id: u32 = e.storage().instance().get(&Key::Next).unwrap_or(0);
        e.storage().instance().set(&Key::Next, &(id + 1));
        stats_update(&e, |s| s.created += 1);
        let life = lifetime_for(&e, expires_at);

        let g = Gift {
            sender: sender.clone(),
            token: token.clone(),
            amount,
            claim_key,
            created_at: now,
            expires_at,
            note,
            status: Status::Open,
            recipient: None,
            closed_at: 0,
        };
        save(&e, id, &g);
        keep(&e, &Key::Gift(id), life);
        e.storage().persistent().set(&key_slot, &id);
        keep(&e, &key_slot, life);
        mine.push_back(id);
        e.storage().persistent().set(&sender_slot, &mine);
        keep(&e, &sender_slot, life);

        GiftCreated { id, sender, token, amount, expires_at }.publish(&e);
        id
    }

    /// The exact bytes the link key must sign to release gift `id` to `recipient`.
    pub fn claim_message(e: Env, id: u32, recipient: Address) -> Bytes {
        let mut m = Bytes::from_slice(&e, DOMAIN);
        m.append(&e.current_contract_address().to_xdr(&e));
        m.extend_from_array(&id.to_be_bytes());
        m.append(&recipient.to_xdr(&e));
        m
    }

    /// Release gift `id` to `recipient`. Needs the recipient's own authorization and a signature
    /// from the gift's link key over [`Self::claim_message`].
    pub fn claim(e: Env, id: u32, recipient: Address, signature: BytesN<64>) {
        recipient.require_auth();
        let mut g = load(&e, id);
        require_open(&e, &g);
        let now = e.ledger().timestamp();
        if now >= g.expires_at {
            panic_with_error!(&e, Error::Expired);
        }
        let msg = Self::claim_message(e.clone(), id, recipient.clone());
        e.crypto().ed25519_verify(&g.claim_key, &msg, &signature);

        g.status = Status::Claimed;
        g.recipient = Some(recipient.clone());
        g.closed_at = now;
        save(&e, id, &g);
        stats_update(&e, |s| s.claimed += 1);

        // The token enforces its own rules here (identity, country, limits). If the recipient may
        // not hold it, this panics and the whole claim reverts, so the gift stays open.
        token::Client::new(&e, &g.token).transfer(&e.current_contract_address(), &recipient, &g.amount);
        GiftClaimed { id, recipient, amount: g.amount }.publish(&e);
    }

    /// After expiry, anyone may call this; the tokens always go back to the sender.
    pub fn refund(e: Env, id: u32) {
        let mut g = load(&e, id);
        require_open(&e, &g);
        let now = e.ledger().timestamp();
        if now < g.expires_at {
            panic_with_error!(&e, Error::NotExpired);
        }
        g.status = Status::Refunded;
        g.closed_at = now;
        save(&e, id, &g);
        stats_update(&e, |s| s.refunded += 1);
        token::Client::new(&e, &g.token).transfer(&e.current_contract_address(), &g.sender, &g.amount);
        GiftRefunded { id, sender: g.sender.clone(), amount: g.amount }.publish(&e);
    }

    /// The sender takes an open gift back before anyone claims it.
    pub fn cancel(e: Env, id: u32) {
        let mut g = load(&e, id);
        g.sender.require_auth();
        require_open(&e, &g);
        g.status = Status::Cancelled;
        g.closed_at = e.ledger().timestamp();
        save(&e, id, &g);
        stats_update(&e, |s| s.cancelled += 1);
        token::Client::new(&e, &g.token).transfer(&e.current_contract_address(), &g.sender, &g.amount);
        GiftCancelled { id, sender: g.sender.clone(), amount: g.amount }.publish(&e);
    }

    pub fn get(e: Env, id: u32) -> Gift {
        load(&e, id)
    }

    /// Gift id for a link key's public half, so a link can be opened from the key alone.
    pub fn id_for_key(e: Env, claim_key: BytesN<32>) -> u32 {
        e.storage()
            .persistent()
            .get(&Key::ByKey(claim_key))
            .unwrap_or_else(|| panic_with_error!(&e, Error::NotFound))
    }

    pub fn gifts_of(e: Env, sender: Address) -> Vec<u32> {
        e.storage().persistent().get(&Key::BySender(sender)).unwrap_or(Vec::new(&e))
    }

    pub fn count(e: Env) -> u32 {
        e.storage().instance().get(&Key::Next).unwrap_or(0)
    }

    pub fn stats(e: Env) -> Stats {
        e.storage().instance().get(&Key::Stats).unwrap_or_default()
    }
}

#[cfg(test)]
mod test;
