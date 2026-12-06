import * as THREE from 'three'
import './style.css'

const app = document.querySelector('#app')

// ---------- HUD (heads-up display) ----------
const hud = document.createElement('div')
hud.id = 'hud'
hud.textContent = '0 km/h'
app.appendChild(hud)

const hint = document.createElement('div')
hint.id = 'hint'
hint.textContent = 'W / A / S / D or arrows to drive  |  R to reset'
app.appendChild(hint)

const warning = document.createElement('div')
warning.id = 'warning'
warning.textContent = 'OFF TRACK'
app.appendChild(warning)

const lapPanel = document.createElement('div')
lapPanel.id = 'laps'
lapPanel.innerHTML = `
  <div><span>LAP</span><b id="lap-count">-</b></div>
  <div><span>TIME</span><b id="lap-time">--:--.---</b></div>
  <div><span>LAST</span><b id="lap-last">--:--.---</b></div>
  <div><span>BEST</span><b id="lap-best">--:--.---</b></div>
`
app.appendChild(lapPanel)

const lapCountEl = lapPanel.querySelector('#lap-count')
const lapTimeEl = lapPanel.querySelector('#lap-time')
const lapLastEl = lapPanel.querySelector('#lap-last')
const lapBestEl = lapPanel.querySelector('#lap-best')

// Turns seconds into m:ss.mmm
function formatTime(seconds) {
  if (seconds === null) return '--:--.---'
  const minutes = Math.floor(seconds / 60)
  const rest = seconds - minutes * 60
  return `${minutes}:${rest.toFixed(3).padStart(6, '0')}`
}

// ---------- Scene, camera, renderer ----------
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x87b5e8)
scene.fog = new THREE.Fog(0x87b5e8, 40, 150)

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.5,
  500
)
camera.position.set(0, 6, 12)

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
app.appendChild(renderer.domElement)

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.0))
const sun = new THREE.DirectionalLight(0xffffff, 1.5)
sun.position.set(20, 30, 10)
scene.add(sun)

// ---------- Ground ----------
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(4000, 4000),
  new THREE.MeshStandardMaterial({ color: 0xd8b878 })
)
ground.rotation.x = -Math.PI / 2
scene.add(ground)

// ---------- Track ----------
const TRACK_WIDTH = 14
const OFF_TRACK_DISTANCE = TRACK_WIDTH / 2 + 0.5

// Control points as [x, z] in metres. -Z is "north", so the first
// straight runs north through the origin and the lap runs clockwise.
const controlPoints = [
  [0, 150],
  [0, 0],
  [0, -150],
  [0, -300],
  [30, -380],
  [110, -420],
  [200, -400],
  [260, -340],
  [250, -260],
  [190, -220],
  [170, -150],
  [230, -90],
  [320, -80],
  [400, -20],
  [390, 70],
  [320, 120],
  [250, 200],
  [180, 300],
  [80, 330],
  [-20, 300],
  [-60, 230],
].map(([x, z]) => new THREE.Vector3(x, 0, z))

// A smooth closed curve that passes through every control point
const trackCurve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal')

// Builds a flat ribbon that follows the curve.
// offset = sideways shift from the centreline (positive = left of travel)
function buildRibbon(curve, segments, offset, width, color, y) {
  const positions = []
  const indices = []
  const point = new THREE.Vector3()
  const tangent = new THREE.Vector3()

  for (let i = 0; i < segments; i++) {
    const t = i / segments
    curve.getPointAt(t, point)
    curve.getTangentAt(t, tangent)

    // The left side of the direction of travel
    const lx = tangent.z
    const lz = -tangent.x
    const leftEdge = offset + width / 2
    const rightEdge = offset - width / 2

    positions.push(point.x + lx * leftEdge, y, point.z + lz * leftEdge)
    positions.push(point.x + lx * rightEdge, y, point.z + lz * rightEdge)
  }

  // Join each pair of vertices to the next pair with two triangles
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments
    const a = i * 2
    const b = i * 2 + 1
    const c = j * 2
    const d = j * 2 + 1
    indices.push(a, b, c, b, d, c)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide })
  )
}

const SEGMENTS = 800

// Asphalt
scene.add(buildRibbon(trackCurve, SEGMENTS, 0, TRACK_WIDTH, 0x2f3136, 0.05))
// White edge lines
scene.add(buildRibbon(trackCurve, SEGMENTS, TRACK_WIDTH / 2 - 0.5, 0.6, 0xffffff, 0.08))
scene.add(buildRibbon(trackCurve, SEGMENTS, -(TRACK_WIDTH / 2 - 0.5), 0.6, 0xffffff, 0.08))

// Start / finish line, just ahead of where the car starts
const START_LINE_Z = -10
const startLine = new THREE.Mesh(
  new THREE.BoxGeometry(TRACK_WIDTH, 0.04, 1.5),
  new THREE.MeshStandardMaterial({ color: 0xffffff })
)
startLine.position.set(0, 0.1, START_LINE_Z)
scene.add(startLine)

// ---------- Track queries ----------
// 1000 evenly spaced points along the centreline. We use them to answer:
// "how far is the car from the road, and how far around the lap is it?"
const SAMPLE_COUNT = 1000
const trackSamples = trackCurve.getSpacedPoints(SAMPLE_COUNT).slice(0, SAMPLE_COUNT)

function nearestTrack(x, z) {
  let bestIndex = 0
  let bestSq = Infinity
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const dx = trackSamples[i].x - x
    const dz = trackSamples[i].z - z
    const d = dx * dx + dz * dz
    if (d < bestSq) {
      bestSq = d
      bestIndex = i
    }
  }
  return { index: bestIndex, distance: Math.sqrt(bestSq) }
}

// Distance between two sample indices, wrapping around the loop
function circularDistance(a, b) {
  const d = Math.abs(a - b)
  return Math.min(d, SAMPLE_COUNT - d)
}

// A checkpoint on the opposite side of the circuit from the start line
const START_INDEX = nearestTrack(0, START_LINE_Z).index
const HALFWAY_INDEX = (START_INDEX + SAMPLE_COUNT / 2) % SAMPLE_COUNT

// ---------- Trackside cone markers (kept off the road) ----------
// InstancedMesh draws many copies of one shape in a single draw call
const spacing = 25
const range = 500
const perSide = (range * 2) / spacing + 1
const markers = new THREE.InstancedMesh(
  new THREE.ConeGeometry(0.6, 1.6, 8),
  new THREE.MeshStandardMaterial({ color: 0xe8590c }),
  perSide * perSide
)
const matrix = new THREE.Matrix4()
let markerCount = 0
for (let x = -range; x <= range; x += spacing) {
  for (let z = -range; z <= range; z += spacing) {
    if (nearestTrack(x, z).distance < TRACK_WIDTH / 2 + 8) continue // keep the road clear
    matrix.setPosition(x, 0.8, z)
    markers.setMatrixAt(markerCount++, matrix)
  }
}
markers.count = markerCount
scene.add(markers)

// ---------- Placeholder car ----------
const car = new THREE.Group()

const body = new THREE.Mesh(
  new THREE.BoxGeometry(2, 0.8, 4),
  new THREE.MeshStandardMaterial({ color: 0x8a1538 })
)
body.position.y = 0.6
car.add(body)

const cabin = new THREE.Mesh(
  new THREE.BoxGeometry(1.4, 0.6, 1.6),
  new THREE.MeshStandardMaterial({ color: 0x2b0a14 })
)
cabin.position.set(0, 1.25, 0.3)
car.add(cabin)

// White stripe on the front so we can see which way the car faces
const nose = new THREE.Mesh(
  new THREE.BoxGeometry(1.6, 0.2, 0.3),
  new THREE.MeshStandardMaterial({ color: 0xffffff })
)
nose.position.set(0, 0.7, -2.0)
car.add(nose)

scene.add(car)

// ---------- Driving model ----------
// Units: speed is in metres per second, angles in radians
const config = {
  maxSpeed: 40,
  reverseMaxSpeed: 12,
  acceleration: 18,
  braking: 40,
  friction: 8,
  turnRate: 1.8,
  offTrackMaxSpeed: 14, // about 50 km/h on sand
  offTrackDrag: 25, // how hard the sand slows you down
}

const state = {
  speed: 0,
  heading: 0, // 0 = facing -Z, which is "forward" in Three.js
}

let offTrack = false

// ---------- Lap timing ----------
const lap = {
  active: false, // becomes true when we first cross the start line
  time: 0, // seconds on the current lap
  count: 0, // completed laps
  last: null,
  best: null,
  passedHalfway: false,
}

function resetCar() {
  car.position.set(0, 0, 0)
  state.speed = 0
  state.heading = 0
  car.rotation.y = 0
  lap.active = false
  lap.time = 0
  lap.passedHalfway = false
}

function updateLap(prevZ, dt, track) {
  const x = car.position.x
  const z = car.position.z

  // Tick the checkpoint on the far side of the circuit
  if (lap.active && circularDistance(track.index, HALFWAY_INDEX) < 30) {
    lap.passedHalfway = true
  }

  // Did we cross the start line heading north (-Z) during this frame?
  const crossed =
    prevZ > START_LINE_Z && z <= START_LINE_Z && Math.abs(x) < TRACK_WIDTH / 2

  if (crossed) {
    // What fraction of this frame passed before the line was crossed
    const fraction = (prevZ - START_LINE_Z) / (prevZ - z)

    if (!lap.active) {
      // First crossing: start the clock
      lap.active = true
      lap.time = dt * (1 - fraction)
      lap.passedHalfway = false
    } else if (lap.passedHalfway) {
      // A valid lap: we went round the whole circuit
      const finished = lap.time + dt * fraction
      lap.last = finished
      lap.best = lap.best === null ? finished : Math.min(lap.best, finished)
      lap.count += 1
      lap.time = dt * (1 - fraction)
      lap.passedHalfway = false
    } else {
      // Crossed without doing the lap (for example driving back and forth)
      lap.time += dt
    }
  } else if (lap.active) {
    lap.time += dt
  }
}

// ---------- Input ----------
// We store which keys are currently held down, and read them every frame
const keys = new Set()

window.addEventListener('keydown', (event) => {
  keys.add(event.code)
  if (event.code === 'KeyR') resetCar()
  if (event.code.startsWith('Arrow') || event.code === 'Space') {
    event.preventDefault() // stop the page from scrolling
  }
})
window.addEventListener('keyup', (event) => keys.delete(event.code))
window.addEventListener('blur', () => keys.clear()) // avoid "stuck" keys

function updateCar(dt) {
  const throttle = keys.has('KeyW') || keys.has('ArrowUp')
  const brake = keys.has('KeyS') || keys.has('ArrowDown')
  const left = keys.has('KeyA') || keys.has('ArrowLeft')
  const right = keys.has('KeyD') || keys.has('ArrowRight')

  // Speed
  if (throttle) {
    state.speed += (state.speed < 0 ? config.braking : config.acceleration) * dt
  } else if (brake) {
    state.speed -= (state.speed > 0 ? config.braking : config.acceleration) * dt
  } else {
    // No pedal pressed: friction slowly brings the car to a stop
    const drag = config.friction * dt
    if (Math.abs(state.speed) <= drag) state.speed = 0
    else state.speed -= Math.sign(state.speed) * drag
  }

  // Sand: if we are above the off-track speed limit, slow down toward it
  const topSpeed = offTrack ? config.offTrackMaxSpeed : config.maxSpeed
  if (state.speed > topSpeed) {
    state.speed = Math.max(topSpeed, state.speed - config.offTrackDrag * dt)
  }
  state.speed = THREE.MathUtils.clamp(
    state.speed,
    -config.reverseMaxSpeed,
    config.maxSpeed
  )

  // Steering only works while moving, and flips when reversing (like a real car)
  const steerInput = (left ? 1 : 0) - (right ? 1 : 0)
  const speedFactor = Math.min(Math.abs(state.speed) / 10, 1)
  const direction = state.speed >= 0 ? 1 : -1
  state.heading += steerInput * config.turnRate * speedFactor * direction * dt

  // Move along the direction the car is facing
  car.position.x += -Math.sin(state.heading) * state.speed * dt
  car.position.z += -Math.cos(state.heading) * state.speed * dt
  car.rotation.y = state.heading
}

// ---------- Chase camera ----------
const cameraTarget = new THREE.Vector3()
const lookTarget = new THREE.Vector3()

function updateCamera(dt) {
  // Aim for a point behind and above the car
  cameraTarget.set(
    car.position.x + Math.sin(state.heading) * 10,
    car.position.y + 5,
    car.position.z + Math.cos(state.heading) * 10
  )
  // Frame-rate independent smoothing: glide toward the target
  camera.position.lerp(cameraTarget, 1 - Math.exp(-5 * dt))

  // Look slightly ahead of the car
  lookTarget.set(
    car.position.x - Math.sin(state.heading) * 5,
    car.position.y + 1,
    car.position.z - Math.cos(state.heading) * 5
  )
  camera.lookAt(lookTarget)
}

// ---------- Resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})

// ---------- Game loop ----------
const clock = new THREE.Clock()

function animate() {
  requestAnimationFrame(animate)

  // dt = seconds since the last frame; capped so a lag spike can't teleport the car
  const dt = Math.min(clock.getDelta(), 0.05)

  const prevZ = car.position.z
  updateCar(dt)

  const track = nearestTrack(car.position.x, car.position.z)
  offTrack = track.distance > OFF_TRACK_DISTANCE
  updateLap(prevZ, dt, track)
  updateCamera(dt)

  // HUD
  hud.textContent = `${Math.round(Math.abs(state.speed) * 3.6)} km/h`
  warning.classList.toggle('show', offTrack)
  lapCountEl.textContent = lap.active ? String(lap.count + 1) : '-'
  lapTimeEl.textContent = lap.active ? formatTime(lap.time) : '--:--.---'
  lapLastEl.textContent = formatTime(lap.last)
  lapBestEl.textContent = formatTime(lap.best)

  renderer.render(scene, camera)
}

animate()