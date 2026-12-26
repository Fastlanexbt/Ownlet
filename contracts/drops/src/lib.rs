#![no_std]
#![allow(clippy::needless_borrows_for_generic_args)]
//! # Ownlet group gifts ("drops")
//!
//! One link for a group: a sender locks `per_claim × slots` of a token behind one link key, and each
//! wallet that holds the link can claim one share of it, once. Every claim is an ordinary transfer of
//! the token, so a regulated stock still checks each recipient (verified holder, allowed country).
//!
//! * No admin, no upgrade: nobody, including Ownlet, can move a drop's tokens except a claim, the
//!   sender's close, or the refund to the sender after expiry.
//! * A claim signature names this contract, the drop and the recipient, so a signature made for one
//!   wallet can't be used by another.
//! * One claim per wallet. Note: the stock's own issuer decides who is a distinct verified holder;
//!   Ownlet can't stop one person holding several verified wallets.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    xdr::ToXdr, Address, Bytes, BytesN, Env, String, Vec,
};

const DAY: u32 = 17_280;
const LEDGER_SECS: u64 = 5;
const AFTER_EXPIRY: u32 = DAY * 2;
const MIN_LIFETIME_SECS: u64 = 3_600;
const MAX_LIFETIME_SECS: u64 = 90 * 86_400;
pub const MIN_SLOTS: u32 = 2;
pub const MAX_SLOTS: u32 = 500;
const MAX_NOTE_BYTES: u32 = 400;
const MAX_DROPS_PER_SENDER: u32 = 200;
const DOMAIN: &[u8] = b"ownlet-drop-claim-v1";

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Open,
    Done,
    Closed,
    Refunded,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Drop {
    pub sender: Address,
    pub token: Address,
    pub per_claim: i128,
    pub slots: u32,
    pub claimed: u32,
    pub claim_key: BytesN<32>,
    pub created_at: u64,
    pub expires_at: u64,
    pub note: String,
    pub status: Status,
    pub closed_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Stats {
    pub created: u32,
    pub claims: u32,
    pub done: u32,
    pub closed: u32,
    pub refunded: u32,
}

#[contracttype]
#[allow(clippy::enum_variant_names)]
enum Key {
    Next,
    Stats,
    Drop(u32),
    ByKey(BytesN<32>),
    BySender(Address),
    Claimed(u32, Address),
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
    TooManyDrops = 9,
    BadSlots = 10,
    AlreadyClaimed = 11,
}

#[contractevent(topics = ["drop", "created"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DropCreated {
    #[topic]
    pub id: u32,
    #[topic]
    pub sender: Address,
    pub token: Address,
    pub per_claim: i128,
    pub slots: u32,
    pub expires_at: u64,
}

#[contractevent(topics = ["drop", "claimed"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DropClaimed {
    #[topic]
    pub id: u32,
    #[topic]
    pub recipient: Address,
    pub amount: i128,
    pub left: u32,
}

#[contractevent(topics = ["drop", "returned"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DropReturned {
    #[topic]
    pub id: u32,
    #[topic]
    pub sender: Address,
    pub amount: i128,
    pub expired: bool,
}

#[contract]
pub struct Drops;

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
fn load(e: &Env, id: u32) -> Drop {
    e.storage().persistent().get(&Key::Drop(id)).unwrap_or_else(|| panic_with_error!(e, Error::NotFound))
}
fn save(e: &Env, id: u32, d: &Drop) {
    e.storage().persistent().set(&Key::Drop(id), d);
}
fn stats_update(e: &Env, f: impl FnOnce(&mut Stats)) {
    let mut s: Stats = e.storage().instance().get(&Key::Stats).unwrap_or_default();
    f(&mut s);
    e.storage().instance().set(&Key::Stats, &s);
}
fn left_amount(d: &Drop) -> i128 {
    d.per_claim * (d.slots - d.claimed) as i128
}

#[contractimpl]
impl Drops {
    /// Lock `per_claim × slots` of `token` from `sender` as a group gift. Returns the drop id.
    #[allow(clippy::too_many_arguments)]
    pub fn create(
        e: Env,
        sender: Address,
        token: Address,
        per_claim: i128,
        slots: u32,
        claim_key: BytesN<32>,
        expires_at: u64,
        note: String,
    ) -> u32 {
        sender.require_auth();
        if per_claim <= 0 {
            panic_with_error!(&e, Error::BadAmount);
        }
        if !(MIN_SLOTS..=MAX_SLOTS).contains(&slots) {
            panic_with_error!(&e, Error::BadSlots);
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
        if mine.len() >= MAX_DROPS_PER_SENDER {
            panic_with_error!(&e, Error::TooManyDrops);
        }
        let total = per_claim.checked_mul(slots as i128).unwrap_or_else(|| panic_with_error!(&e, Error::BadAmount));
        token::Client::new(&e, &token).transfer(&sender, &e.current_contract_address(), &total);

        let id: u32 = e.storage().instance().get(&Key::Next).unwrap_or(0);
        e.storage().instance().set(&Key::Next, &(id + 1));
        stats_update(&e, |s| s.created += 1);
        let life = lifetime_for(&e, expires_at);
        let d = Drop {
            sender: sender.clone(),
            token: token.clone(),
            per_claim,
            slots,
            claimed: 0,
            claim_key,
            created_at: now,
            expires_at,
            note,
            status: Status::Open,
            closed_at: 0,
        };
        save(&e, id, &d);
        keep(&e, &Key::Drop(id), life);
        e.storage().persistent().set(&key_slot, &id);
        keep(&e, &key_slot, life);
        mine.push_back(id);
        e.storage().persistent().set(&sender_slot, &mine);
        keep(&e, &sender_slot, life);
        DropCreated { id, sender, token, per_claim, slots, expires_at }.publish(&e);
        id
    }

    /// The exact bytes the link key signs to let `recipient` claim one share of drop `id`.
    pub fn claim_message(e: Env, id: u32, recipient: Address) -> Bytes {
        let mut m = Bytes::from_slice(&e, DOMAIN);
        m.append(&e.current_contract_address().to_xdr(&e));
        m.extend_from_array(&id.to_be_bytes());
        m.append(&recipient.to_xdr(&e));
        m
    }

    /// Claim one share of drop `id` into `recipient`, once per wallet. Needs the recipient's own
    /// approval and the link key's signature over [`Self::claim_message`].
    pub fn claim(e: Env, id: u32, recipient: Address, signature: BytesN<64>) -> i128 {
        recipient.require_auth();
        let mut d = load(&e, id);
        if d.status != Status::Open {
            panic_with_error!(&e, Error::NotOpen);
        }
        let now = e.ledger().timestamp();
        if now >= d.expires_at {
            panic_with_error!(&e, Error::Expired);
        }
        let slot = Key::Claimed(id, recipient.clone());
        if e.storage().persistent().has(&slot) {
            panic_with_error!(&e, Error::AlreadyClaimed);
        }
        let msg = Self::claim_message(e.clone(), id, recipient.clone());
        e.crypto().ed25519_verify(&d.claim_key, &msg, &signature);

        d.claimed += 1;
        if d.claimed == d.slots {
            d.status = Status::Done;
            d.closed_at = now;
            stats_update(&e, |s| s.done += 1);
        }
        save(&e, id, &d);
        e.storage().persistent().set(&slot, &true);
        keep(&e, &slot, lifetime_for(&e, d.expires_at));
        stats_update(&e, |s| s.claims += 1);
        // The token's own rules run here; a refused recipient reverts the whole claim.
        token::Client::new(&e, &d.token).transfer(&e.current_contract_address(), &recipient, &d.per_claim);
        DropClaimed { id, recipient, amount: d.per_claim, left: d.slots - d.claimed }.publish(&e);
        d.per_claim
    }

    /// The sender closes an open drop; what nobody has claimed yet goes back to them.
    pub fn close(e: Env, id: u32) {
        let mut d = load(&e, id);
        d.sender.require_auth();
        if d.status != Status::Open {
            panic_with_error!(&e, Error::NotOpen);
        }
        let back = left_amount(&d);
        d.status = Status::Closed;
        d.closed_at = e.ledger().timestamp();
        save(&e, id, &d);
        stats_update(&e, |s| s.closed += 1);
        token::Client::new(&e, &d.token).transfer(&e.current_contract_address(), &d.sender, &back);
        DropReturned { id, sender: d.sender.clone(), amount: back, expired: false }.publish(&e);
    }

    /// After expiry, anyone may call this; what is left always goes back to the sender.
    pub fn refund(e: Env, id: u32) {
        let mut d = load(&e, id);
        if d.status != Status::Open {
            panic_with_error!(&e, Error::NotOpen);
        }
        let now = e.ledger().timestamp();
        if now < d.expires_at {
            panic_with_error!(&e, Error::NotExpired);
        }
        let back = left_amount(&d);
        d.status = Status::Refunded;
        d.closed_at = now;
        save(&e, id, &d);
        stats_update(&e, |s| s.refunded += 1);
        token::Client::new(&e, &d.token).transfer(&e.current_contract_address(), &d.sender, &back);
        DropReturned { id, sender: d.sender.clone(), amount: back, expired: true }.publish(&e);
    }

    pub fn get(e: Env, id: u32) -> Drop {
        load(&e, id)
    }
    pub fn has_claimed(e: Env, id: u32, who: Address) -> bool {
        e.storage().persistent().has(&Key::Claimed(id, who))
    }
    pub fn id_for_key(e: Env, claim_key: BytesN<32>) -> u32 {
        e.storage().persistent().get(&Key::ByKey(claim_key)).unwrap_or_else(|| panic_with_error!(&e, Error::NotFound))
    }
    pub fn drops_of(e: Env, sender: Address) -> Vec<u32> {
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
