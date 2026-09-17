import Link from "next/link";

export default function Home() {
  return (
    <main className="landing">
      <p className="eyebrow">MALLOW</p>
      <h1>Make space for ideas.</h1>
      <p className="lede">A collaborative whiteboard for sketches, flowcharts, decisions, and the small sparks that become real work.</p>
      <div className="actions"><Link className="button" href="/boards">Open your boards</Link><Link className="text-link" href="/auth/sign-in">Sign in</Link></div>
    </main>
  );
}
