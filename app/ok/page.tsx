/** Plain HTML health page — if this is blank too, the browser tab/cache is the problem. */
export default function OkPage() {
  return (
    <main style={{ fontFamily: "system-ui", padding: 40 }}>
      <h1>ACP is up</h1>
      <p>
        If you see this text, Chrome can load the server. Open{" "}
        <a href="/">the chat</a> next.
      </p>
    </main>
  );
}
