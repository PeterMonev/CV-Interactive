// Time, handed out a few milliseconds at a go.
//
// Most of the trip is put together while somebody is already looking at the
// beginning of it. A frame is sixteen milliseconds, so nothing may take more
// than a few of them in one piece. Whoever has a lot to do asks here before
// every piece of it, and what will be needed soonest goes first.

// how close a place has to be before it is built no matter what is going on
const NEAR = 1.4;

// soon: how far away something still is, given what it was asked for with;
// calm: whether a frame that comes late would go unnoticed;
// hurry: whether everybody is waiting for what is here, and for nothing else
export function createPace({ soon, calm, hurry = () => false }) {
  const waiting = [];
  let watched = false;
  let posted = false;
  let busy = false;
  let dead = false;
  let last = -1e9;

  // Before anybody is watching, and in a tab nobody is looking at, there are no
  // frames to fit in between, and there can be a lot more at once.
  const free = () => !watched || document.hidden;
  const channel = new MessageChannel();
  const post = () => {
    if (posted || dead || !free()) return;
    posted = true;
    channel.port2.postMessage(0);
  };
  channel.port1.onmessage = async () => {
    posted = false;
    if (!free()) return;
    if (await serve(10)) post();
  };
  document.addEventListener("visibilitychange", post);

  function next() {
    let best = -1;
    let least = hurry() ? 0 : Infinity;
    for (let i = 0; i < waiting.length; i++) {
      const { what, large } = waiting[i];
      const far = soon(what);
      if (far >= least || (large && far > NEAR && !free() && !calm())) continue;
      least = far;
      best = i;
    }
    return best < 0 ? null : waiting.splice(best, 1)[0];
  }

  // gives back whether there was anything to do
  async function serve(ms) {
    if (busy || dead) return false;
    busy = true;
    const end = performance.now() + ms;
    let some = false;
    while (performance.now() < end) {
      const one = next();
      if (!one) break;
      some = true;
      if (one.large) last = performance.now();
      one.go();
      // They are at it now, and will be back in the line for their next piece
      // before this gets to look at the clock again.
      for (let i = 0; i < 8; i++) await null;
      if (one.large && !free() && !hurry()) break;
    }
    busy = false;
    return some;
  }

  return {
    // Resolves when there is time for one more piece. large: it is the graphics
    // card that will be busy with it, so one of those is enough for a frame.
    ask(what, large = false) {
      return new Promise((go) => {
        waiting.push({ what, large, go });
        post();
      });
    },
    serve,
    // somebody is watching from now on
    watch() {
      watched = true;
    },
    // how long ago the last large piece was
    since: () => performance.now() - last,
    dispose() {
      dead = true;
      waiting.length = 0;
      document.removeEventListener("visibilitychange", post);
      channel.port1.close();
    },
  };
}
