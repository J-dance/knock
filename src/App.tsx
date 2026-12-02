import { useRoom } from "./useRoom";

/** Plain placeholder screens. The 3D door and room replace these at stage 4. */
export function App() {
  const { state, fading, knock, leave } = useRoom();

  if (state.place === "arriving") return <main />;

  if (state.place === "inside") {
    return (
      <main className="room">
        <p>You are inside.</p>
        <p className="quiet" role="status">
          {fading ? "The light is beginning to fade." : ""}
        </p>
        <button type="button" className="leave" onClick={leave}>
          Leave
        </button>
      </main>
    );
  }

  return (
    <main>
      <button type="button" className="door" onClick={knock} disabled={state.knocking}>
        <span>Knock</span>
      </button>
      <p className="quiet" role="status">
        {state.message}
      </p>
    </main>
  );
}
