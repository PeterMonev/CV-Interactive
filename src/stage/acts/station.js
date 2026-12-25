import * as THREE from "three";

// The wheel goes round. The hub it turns on does not, so that whoever flies
// through it finds the floors where a floor should be.
export function createStation(props) {
  const group = new THREE.Group();
  const wheel = new THREE.Group();
  wheel.add(props.clone("wheel"), props.clone("glass"));
  group.add(wheel, props.clone("hub"), props.clone("tunnel"));
  return {
    group,
    update(time, k) {
      wheel.rotation.z = time * 0.035;
      props.show("station", k);
    },
    // everything in it belongs to props
    dispose() {},
  };
}
