import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { STEM } from '../utils/petalCoordinates'

const DEG = Math.PI / 180

/**
 * Scripted cinematography while the flower grows (values tweened by the master timeline),
 * then hands over to mouse/touch orbit + zoom with a slow auto-orbit.
 */
export default function CameraController({ cam, uniforms, free }) {
  const { camera, size } = useThree()
  const controls = useRef()
  // auto-rotation pauses while the user drags or zooms, and resumes 4 s after they stop
  const [auto, setAuto] = useState(true)
  const resume = useRef()
  useEffect(() => () => clearTimeout(resume.current), [])
  const target = useRef(new THREE.Vector3(0, 1, 0))
  const curve = useMemo(() => new THREE.CubicBezierCurve3(STEM.P0, STEM.P1, STEM.P2, STEM.P3), [])
  const tmp = useMemo(() => new THREE.Vector3(), [])

  const view = useMemo(() => new URLSearchParams(window.location.search).get('view')?.split(',').map(Number), [])

  const settled = useRef(false)
  useFrame(() => {
    if (free) {
      // once free, glide the orbit centre from the stem base up to the bloom, so zoom and orbit work around the flower itself
      if (!settled.current && controls.current) {
        curve.getPoint(1, tmp)
        tmp.y += 0.5
        controls.current.target.lerp(tmp, 0.04)
        if (controls.current.target.distanceTo(tmp) < 0.01) settled.current = true
      }
      return
    }
    if (view) Object.assign(cam, { radius: view[0], az: view[1], el: view[2], ty: view[3], follow: 0 })
    // follow the bud as the stem lifts it; keep the whole sculpture in frame on any aspect
    curve.getPoint(uniforms.uGrow.value, tmp)
    tmp.y += 0.3 + 0.5 * uniforms.uBudScale.value
    const fixed = new THREE.Vector3(0, cam.ty, 0)
    target.current.copy(fixed).lerp(tmp, cam.follow)
    const aspect = size.width / size.height
    const r = cam.radius / Math.min(1, aspect * 0.95)
    const az = cam.az * DEG,
      el = cam.el * DEG
    camera.position.set(
      target.current.x + r * Math.cos(el) * Math.sin(az),
      Math.max(0.25, target.current.y + r * Math.sin(el)),
      target.current.z + r * Math.cos(el) * Math.cos(az),
    )
    camera.lookAt(target.current)
  })

  useEffect(() => {
    if (free && controls.current) {
      controls.current.target.copy(target.current)
      controls.current.update()
    }
  }, [free])

  return (
    <OrbitControls
      ref={controls}
      enabled={free}
      enableDamping
      dampingFactor={0.06}
      autoRotate={free && auto}
      onStart={() => {
        clearTimeout(resume.current)
        setAuto(false)
      }}
      onEnd={() => {
        clearTimeout(resume.current)
        resume.current = setTimeout(() => setAuto(true), 4000)
      }}
      autoRotateSpeed={2} // one full turn every 30 s; original was 0.35
      minDistance={0.6}
      maxDistance={30}
      maxPolarAngle={Math.PI / 2 - 0.04}
    />
  )
}
