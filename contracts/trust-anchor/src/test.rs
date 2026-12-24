extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    vec,
};

fn setup() -> (Env, TrustAnchorClient<'static>, Address) {
    let env = Env::default();
    env.ledger().set_timestamp(1_800_000_000);
    let admin = Address::generate(&env);
    let id = env.register(TrustAnchor, (admin.clone(),));
    (env.clone(), TrustAnchorClient::new(&env, &id), admin)
}

fn node(env: &Env, a: &BytesN<32>, b: &BytesN<32>) -> BytesN<32> {
    let (low, high) = if a < b { (a, b) } else { (b, a) };
    let mut both = Bytes::from_array(env, &[1]);
    both.append(low.as_ref());
    both.append(high.as_ref());
    env.crypto().sha256(&both).into()
}

#[test]
fn keeps_every_fingerprint_with_its_time() {
    let (env, client, admin) = setup();
    env.mock_all_auths();
    assert_eq!(client.admin(), admin);
    assert_eq!(client.count(), 0);
    let first = BytesN::from_array(&env, &[7; 32]);
    let second = BytesN::from_array(&env, &[8; 32]);
    assert_eq!(client.anchor(&first, &12), 0);
    env.ledger().set_timestamp(1_800_086_400);
    assert_eq!(client.anchor(&second, &13), 1);
    assert_eq!(client.count(), 2);
    let kept = client.get(&0).unwrap();
    assert_eq!((kept.root, kept.people, kept.time), (first, 12, 1_800_000_000));
    assert_eq!(client.get(&1).unwrap().time, 1_800_086_400);
    assert_eq!(client.get(&2), None);
}

#[test]
#[should_panic(expected = "Auth")]
fn only_the_admin_can_add_one() {
    let (env, client, _) = setup();
    client.anchor(&BytesN::from_array(&env, &[7; 32]), &1);
}

#[test]
fn refuses_an_empty_tree() {
    let (env, client, _) = setup();
    env.mock_all_auths();
    let root = BytesN::from_array(&env, &[7; 32]);
    assert_eq!(client.try_anchor(&root, &0), Err(Ok(Error::NobodyIncluded.into())));
    assert_eq!(client.count(), 0);
}

#[test]
fn checks_a_record_against_the_fingerprint() {
    let (env, client, _) = setup();
    env.mock_all_auths();
    let [a, b, c] = [1u8, 2, 3].map(|n| BytesN::from_array(&env, &[n; 32]));
    let ab = node(&env, &a, &b);
    client.anchor(&node(&env, &ab, &c), &3);
    assert!(client.verify(&0, &a, &vec![&env, b.clone(), c.clone()]));
    assert!(client.verify(&0, &b, &vec![&env, a.clone(), c.clone()]));
    assert!(client.verify(&0, &c, &vec![&env, ab.clone()]));
    // Changed, missing, in the wrong order, or from a day that doesn't exist.
    assert!(!client.verify(&0, &BytesN::from_array(&env, &[9; 32]), &vec![&env, b.clone(), c.clone()]));
    assert!(!client.verify(&0, &a, &vec![&env, b.clone()]));
    assert!(!client.verify(&0, &a, &vec![&env, c, b]));
    assert!(!client.verify(&1, &a, &vec![&env]));
}

/// Worked out by the app, for the records "a", "b" and "c". The same numbers are
/// in tests/chain.test.ts.
#[test]
fn does_the_same_sums_as_the_app() {
    let (env, client, _) = setup();
    env.mock_all_auths();
    let hash = |text: &str| {
        let mut bytes = [0u8; 32];
        for (i, byte) in bytes.iter_mut().enumerate() {
            *byte = u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).unwrap();
        }
        BytesN::from_array(&env, &bytes)
    };
    let a = hash("53785934feba7ae00b8bfaaa0729335ace752d10921a3518bcf739a5af4104a3");
    let b = hash("864f3a498339fe4f6b79ae146ab429a0a292914402ef14c25486bbb7dffd2d24");
    let c = hash("f8ef42d287ea004debdf3d832f6f0fcc7151619c1850b8a9c862560f58881f95");
    client.anchor(&hash("d4a4fcd6a1be1b9650dd86e1cfdbdf2aa6623bae4a5a6ff64a52af327fa3a108"), &3);
    assert!(client.verify(&0, &a, &vec![&env, b, c]));
}
