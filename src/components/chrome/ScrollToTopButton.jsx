import { useState, useEffect, useRef, useCallback } from "react";
import * as THREE from "three";
import { guardContext, createRenderer } from "../../utils/gfx.js";
import { useSceneGeneration } from "../../hooks/useSceneGeneration.js";
import { ArrowUp } from "lucide-react";
import { prefersReducedMotion, magneticMove, magneticLeave } from "../../utils/motion.js";
import { travel } from "../../utils/glide.js";

function ScrollTop3D({ onFail, visible }) {
  const mountRef = useRef(null);
  const shown = useRef(visible);
  shown.current = visible;

  const [generation, rebuildScene] = useSceneGeneration();

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;
    const reduced = prefersReducedMotion();

    let renderer;
    let scene;
    let camera;
    let geo;
    let edges;
    let mat;
    let shape;
    // declared out here on purpose: the cleanup below is outside the try, and a
    // const inside it would not exist by the time unmounting calls it
    let unguardContext = null;

    try {
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
      camera.position.z = 3;

      renderer = createRenderer({ antialias: true, alpha: true });
      if (!renderer) {
        // no WebGL here: a plain arrow is better than an empty circle
        onFail();
        return undefined;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(42, 42);
      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }
      container.appendChild(renderer.domElement);
      unguardContext = guardContext(renderer, rebuildScene, { attempt: generation });

      // dodecahedron — more visually interesting than a plain arrow shape,
      // cyan so it reads clearly now that the button has no filled background
      geo = new THREE.TorusGeometry(0.78, 0.32, 6, 12);
      edges = new THREE.EdgesGeometry(geo);
      mat = new THREE.LineBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.95,
      });
      shape = new THREE.LineSegments(edges, mat);
      scene.add(shape);
    } catch (err) {
      onFail();
      return undefined;
    }

    let raf = null;
    function animate() {
      raf = requestAnimationFrame(animate);
      // nobody can see it, so nobody pays for it
      if (!shown.current) return;
      if (!reduced) {
        shape.rotation.y += 0.006;
        shape.rotation.x = Math.sin(performance.now() * 0.0004) * 0.1;
      }
      renderer.render(scene, camera);
    }
    animate();

    return () => {
      if (unguardContext) unguardContext();
      cancelAnimationFrame(raf);
      geo.dispose();
      edges.dispose();
      mat.dispose();
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation]);

  return <div ref={mountRef} className="scroll-top-3d" aria-hidden="true" />;
}

export function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    // Watching the hero section's visibility (rather than doing manual
    // window.scrollY math) works regardless of which element actually
    // scrolls — window/document, or an inner wrapper some sandboxes use —
    // since IntersectionObserver tracks visibility against the real
    // viewport either way.
    const hero = document.getElementById("home");
    if (!hero) {
      setVisible(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => setVisible(!entry.isIntersecting));
      },
      { threshold: 0, rootMargin: "-80% 0px 0px 0px" }
    );
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  const handleFail = useCallback(() => setWebglFailed(true), []);

  function handleClick() {
    travel(0);
  }

  return (
    <button
      type="button"
      className={`scroll-top-btn ${visible ? "scroll-top-visible" : ""}`}
      onClick={handleClick}
      aria-label="Scroll back to top"
      tabIndex={visible ? 0 : -1}
      onMouseMove={magneticMove}
      onMouseLeave={magneticLeave}
    >
      {webglFailed ? <ArrowUp size={20} /> : <ScrollTop3D onFail={handleFail} visible={visible} />}
    </button>
  );
}
