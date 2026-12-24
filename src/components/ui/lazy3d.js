import { Component, lazy, Suspense, createElement } from "react";

// The two small canvases that are not part of the scene behind the page: the
// shape that stands in for the pointer, and the one on the button that goes
// back up. Both sit behind React.lazy so three.js, roughly half the shipped
// JavaScript, never lands in the initial bundle.
//
// A decorative canvas is never worth a blank page. Everything here renders
// inside one React tree, so an exception thrown while one is being built (a
// refused WebGL context, a shader that will not compile on some driver) would
// unmount everything above it. Each fails alone instead, leaving the same empty
// box its loading fallback reserves.
class SceneBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function lazy3D(loader, exportName, className) {
  const Scene = lazy(() =>
    loader().then((mod) => ({ default: mod[exportName] }))
  );
  const fallback = className
    ? createElement("div", { className, "aria-hidden": "true" })
    : null;
  return function Lazy3DBoundary(props) {
    return createElement(
      SceneBoundary,
      { fallback },
      createElement(Suspense, { fallback }, createElement(Scene, props))
    );
  };
}

export const Cursor3D = lazy3D(
  () => import("../chrome/Cursor3D.jsx"),
  "Cursor3D",
  "cursor-3d-wrap"
);
// the scroll-to-top button is fixed-position and hidden until you scroll, so it
// has no box to reserve — null fallback is correct here
export const ScrollToTopButton = lazy3D(
  () => import("../chrome/ScrollToTopButton.jsx"),
  "ScrollToTopButton",
  null
);
