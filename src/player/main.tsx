import { render } from "preact";
import { loadMe } from "../shared/session";
import { PlayerController } from "./controller";
import { Player } from "./Player";
import { isRemote, RemoteController } from "./phoneRemote";
import { Remote } from "./Remote";
import "./player.css";
import "./remote.css";

// the user first, for the language of the controls
loadMe().then(() => {
  // ?remote=1: the phone remote of a session that plays elsewhere, with no picture of its own
  if (isRemote()) {
    document.documentElement.classList.add("remote");
    const ctl = new RemoteController(new URLSearchParams(window.location.search).get("session") || "1");
    render(<Remote ctl={ctl} />, document.getElementById("app")!);
    ctl.start();
    return;
  }
  const ctl = new PlayerController();
  render(<Player ctl={ctl} />, document.getElementById("app")!);
  ctl.start();
});
