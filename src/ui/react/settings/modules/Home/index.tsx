import { SessionView } from "../extras/session/infra.tsx";
import cs from "./index.module.css";

export function Home() {
  return (
    <div className={cs.home}>
      <SessionView />
    </div>
  );
}
