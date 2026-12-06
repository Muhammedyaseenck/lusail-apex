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
hint.textContent = 'W / A / S / D or arrow keys to drive'
app.appendChild(hint)

// ---------- Scene, camera, renderer ----------
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x87b5e8)
scene.fog = new THREE.Fog(0x87b5e8, 40, 150)

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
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

// ---------- Cone markers (so we can feel the motion) ----------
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
    if (x === 0 && z === 0) continue // keep the start position clear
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

// ---------- Input ----------
// We store which keys are currently held down, and read them every frame
const keys = new Set()

window.addEventListener('keydown', (event) => {
  keys.add(event.code)
  if (event.code.startsWith('Arrow') || event.code === 'Space') {
    event.preventDefault() // stop the page from scrolling
  }
})
window.addEventListener('keyup', (event) => keys.delete(event.code))
window.addEventListener('blur', () => keys.clear()) // avoid "stuck" keys

// ---------- Driving model ----------
// Units: speed is in metres per second, angles in radians
const config = {
  maxSpeed: 40,
  reverseMaxSpeed: 12,
  acceleration: 18,
  braking: 40,
  friction: 8,
  turnRate: 1.8,
}

const state = {
  speed: 0,
  heading: 0, // 0 = facing -Z, which is "forward" in Three.js
}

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

  updateCar(dt)
  updateCamera(dt)

  hud.textContent = `${Math.round(Math.abs(state.speed) * 3.6)} km/h`
  renderer.render(scene, camera)
}

animate()