"use client";
import { BLOCKED, C, DEPLOYMENT, TOKEN, contractUrl, countryName, short } from "@/lib/config";
import { Figures, useProof } from "@/components/LiveProof";

const ROWS: [string, string, string][] = [
  ["Gift vault", C.vault, "Holds gifts. No admin, no upgrade: nobody can move, freeze or seize a gift."],
  [`${TOKEN.symbol} stock`, C.token, "OpenZeppelin regulated token (ERC-3643 / SEP-57). Checks both sides of every transfer."],
  ["Identity registry", C.identityRegistry, "Wallet → verified identity, with country of residence."],
  ["Identity verifier", C.identityVerifier, "Confirms a wallet has a valid claim from a trusted claim issuer."],
  ["Compliance", C.compliance, "Runs the stock's rule modules after each transfer; any module can refuse."],
  ["Country rule", C.countryRule, "Refuses holders resident in the countries the issuer blocks."],
  ["Claim issuer", C.claimIssuer, "Checks the issuer's signature on each holder's KYC claim."],
];

export default function RulesPage() {
  const p = useProof();
  return (
    <div className="wrap wide stack-lg" style={{ paddingTop: 20, paddingBottom: 40 }}>
      <div className="stack">
        <h1>The stock decides who can hold it</h1>
        <p className="lede">
          Ownlet doesn&apos;t decide who may receive a share. The stock&apos;s own contracts do, on every transfer, including
          the one out of the gift vault. If a check fails, the whole claim is undone and the gift keeps waiting.
        </p>
      </div>

      <div className="stack">
        <h2>Who can hold {TOKEN.symbol}</h2>
        <ul className="checklist">
          <li>A wallet the issuer has verified (a signed KYC claim in the identity registry).</li>
          <li>Resident outside: {BLOCKED.map(countryName).join(", ")}. These mirror where tokenized US stocks are not offered to retail clients today.</li>
        </ul>
        <p className="small muted">Error codes you may see on chain: #321 wallet not verified, #387 country not allowed.</p>
      </div>

      <div className="stack">
        <h2>Contracts on Stellar testnet</h2>
        <table className="plain">
          <thead><tr><th>Contract</th><th>Address</th><th>Role</th></tr></thead>
          <tbody>
            {ROWS.map(([n, a, r]) => (
              <tr key={a}><td>{n}</td><td><a className="mono" href={contractUrl(a)} target="_blank" rel="noreferrer">{short(a, 6)}</a></td><td>{r}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">
          Deployed {new Date(DEPLOYMENT.deployedAt).toLocaleString()} from OpenZeppelin stellar-contracts @{DEPLOYMENT.openzeppelinCommit.slice(0, 7)}.
          The {TOKEN.symbol} stock is a test asset with no value; tokenized US stocks are planned for Stellar but not live yet.
        </p>
      </div>

      <div className="stack">
        <h2>The vault right now</h2>
        <Figures p={p} />
      </div>
    </div>
  );
}
