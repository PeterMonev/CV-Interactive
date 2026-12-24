import { useState, useEffect, useRef } from "react";
import { whenSeen } from "../utils/seen.js";

// True from the moment the element has been scrolled to.
export function useReveal(threshold = 0.15) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => (ref.current ? whenSeen(ref.current, threshold, () => setVisible(true)) : undefined), [threshold]);

  return [ref, visible];
}
