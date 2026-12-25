// A user's avatar: the picture they chose, or their initial when they chose none or it does not load.
import { useState } from "preact/hooks";

export function UserAvatar({ name, avatar, big }: { name: string; avatar?: string | null; big?: boolean }) {
  const [broken, setBroken] = useState(""); // the address that did not load
  const cls = "avatar" + (big ? " avatar-big" : "");
  if (avatar && broken !== avatar) {
    return <img class={cls} src={avatar} alt="" aria-hidden="true" draggable={false} onError={() => setBroken(avatar)} />;
  }
  return <span class={cls} aria-hidden="true">{name.charAt(0).toUpperCase()}</span>;
}
