"use client";
import { BLOCKED, C, DEPLOYMENT, STOCKS, USDC, contractUrl, countryName, short } from "@/lib/config";
import { Figures, useProof } from "@/components/LiveProof";

const ROWS: [string, string, string][] = [
  ["Gift vault", C.vault, "Holds gifts. No admin, no upgrade: nobody can move, freeze or seize a gift."],
  ["Stock desk", C.desk, "Sells listed stocks for USDC at a price the issuer signed in the last 3 minutes, and delivers in the same transaction. Never holds a buyer's USDC."],
  ["USDC", USDC.contract, "Circle's testnet USDC on Stellar (the Stellar Asset Contract for USDC:GBBD…LA5)."],
  ["Identity registry", C.identityRegistry, "Wallet → verified identity, with country of residence."],
  ["Identity verifier", C.identityVerifier, "Confirms a wallet has a valid claim from a trusted claim issuer."],
  ["Compliance", C.compliance, "Runs the stock's rule modules after each transfer; any module can refuse."],
  ["Country rule", C.countryRule, "Refuses holders resident in the countries the issuer blocks."],
  ["Claim issuer", C.claimIssuer, "Checks the issuer's signature on each holder's KYC claim."],
  ...STOCKS.map((x): [string, string, string] => [`${x.symbol} (${x.company})`, x.contract, "OpenZeppelin regulated token (ERC-3643 / SEP-57). Checks both sides of every transfer."]),
];

export default function RulesPage() {
  const p = useProof();
  return (
    <div className="wrap block-sm stack-lg">
      <div className="pagehead stack">
        <span className="eyebrow">Rules and contracts</span>
        <h1>The stock decides<span className="soft">who can hold it.</span></h1>
        <p className="lede">
          Ownlet doesn&apos;t decide who may receive a share. The stock&apos;s own contracts do, on every transfer, including
          the one out of the gift vault. If a check fails, the whole claim is undone and the gift keeps waiting.
        </p>
      </div>

      <div className="panel stack">
        <h3>Who can hold the stocks</h3>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          <li>A wallet the issuer has verified (a signed KYC claim in the identity registry).</li>
          <li>Resident outside: {BLOCKED.map(countryName).join(", ")}. These mirror where tokenized US stocks are not offered to retail clients today.</li>
        </ul>
        <p className="small muted">All eight stocks share one identity registry and one country rule, so a wallet verified once can hold any of them. Error codes you may see on chain: #321 wallet not verified, #387 country not allowed.</p>
      </div>

      <div className="panel stack">
        <h3>How a purchase is priced</h3>
        <ol style={{ margin: 0, paddingLeft: 20 }} className="stack">
          <li>The issuer&apos;s server reads the stock&apos;s market price (Yahoo Finance on testnet) and signs it with its quote key: the desk, the stock, the price, and a deadline 3 minutes away.</li>
          <li>You approve one transaction in your wallet. The desk checks the signature and the deadline (at most 5 minutes), takes your USDC straight to the issuer&apos;s treasury, and moves the shares out of its stock.</li>
          <li>The stock&apos;s own rules check the recipient on that transfer. If they refuse, everything is undone, USDC included.</li>
        </ol>
        <p className="small muted">The issuer can list or delist stocks and rotate the quote key. It cannot move a buyer&apos;s USDC or anyone&apos;s shares through the desk. On mainnet the price would come from a market data provider or an on-chain oracle such as Pyth.</p>
      </div>

      <div className="panel stack" style={{ overflowX: "auto" }}>
        <h3>Contracts on Stellar testnet</h3>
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
          The stocks are test tokens with no value, priced at the real stocks&apos; market price; tokenized US stocks are planned for Stellar but not live yet.
        </p>
      </div>

      <div className="stack">
        <h3>The vault right now</h3>
        <Figures p={p} />
      </div>
    </div>
  );
}
