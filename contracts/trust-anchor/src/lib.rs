#![no_std]
//! Keeps one fingerprint a day of everybody's Amanah trust record, so that
//! anyone can check a record was not changed after the fact.
//!
//! Only the root of a Merkle tree is stored: no names, no scores, and the cost
//! is the same for ten people or ten million.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Bytes, BytesN, Env, Vec,
};

/// Ledgers close about every five seconds.
const DAY: u32 = 17_280;
const KEEP: u32 = 180 * DAY;

#[contracttype]
#[derive(Clone)]
pub enum Key {
    Admin,
    Count,
    Anchor(u32),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Anchor {
    pub people: u32,
    pub root: BytesN<32>,
    pub time: u64,
}

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq)]
#[repr(u32)]
pub enum Error {
    NobodyIncluded = 1,
}

#[contractevent]
pub struct Anchored {
    #[topic]
    pub index: u32,
    pub root: BytesN<32>,
    pub people: u32,
}

#[contract]
pub struct TrustAnchor;

fn keep_contract(env: &Env) {
    let keep = KEEP.min(env.storage().max_ttl());
    env.storage().instance().extend_ttl(keep / 2, keep);
}

#[contractimpl]
impl TrustAnchor {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
        env.storage().instance().set(&Key::Count, &0u32);
        keep_contract(&env);
    }

    /// Adds a fingerprint and returns its number. Nothing can change or remove
    /// one afterwards, not even the admin.
    pub fn anchor(env: Env, root: BytesN<32>, people: u32) -> u32 {
        Self::admin(env.clone()).require_auth();
        if people == 0 {
            panic_with_error!(&env, Error::NobodyIncluded);
        }
        let index = Self::count(env.clone());
        let key = Key::Anchor(index);
        let time = env.ledger().timestamp();
        env.storage().persistent().set(&key, &Anchor { people, root: root.clone(), time });
        let keep = KEEP.min(env.storage().max_ttl());
        env.storage().persistent().extend_ttl(&key, keep, keep);
        env.storage().instance().set(&Key::Count, &(index + 1));
        keep_contract(&env);
        Anchored { index, root, people }.publish(&env);
        index
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&Key::Admin).unwrap()
    }

    pub fn count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Count).unwrap_or(0)
    }

    pub fn get(env: Env, index: u32) -> Option<Anchor> {
        env.storage().persistent().get(&Key::Anchor(index))
    }

    /// Whether `leaf` is in the tree behind fingerprint `index`. The caller
    /// works out `leaf` from the record itself.
    pub fn verify(env: Env, index: u32, leaf: BytesN<32>, proof: Vec<BytesN<32>>) -> bool {
        let Some(anchor) = Self::get(env.clone(), index) else {
            return false;
        };
        let mut node = leaf;
        for other in proof.iter() {
            let (low, high) = if node < other { (node, other) } else { (other, node) };
            // The leading 1 keeps a branch from ever being mistaken for a leaf.
            let mut both = Bytes::from_array(&env, &[1]);
            both.append(low.as_ref());
            both.append(high.as_ref());
            node = env.crypto().sha256(&both).into();
        }
        node == anchor.root
    }
}

#[cfg(test)]
mod test;
