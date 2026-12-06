import * as THREE from 'three'
import './style.css'

const app = document.querySelector('#app')

// Scene: the container for everything in our 3D world
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x87b5e8)
scene.fog = new THREE.Fog(0x87b5e8, 40, 150)

// Camera: the viewpoint the player sees through
const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  500
)
camera.position.set(0, 6, 12)
camera.lookAt(0, 0, 0)

// Renderer: draws the scene from the camera's view onto a canvas
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
app.appendChild(renderer.domElement)

// Lights: without lights, standard materials render black
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.0))
const sun = new THREE.DirectionalLight(0xffffff, 1.5)
sun.position.set(20, 30, 10)
scene.add(sun)

// Ground
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(500, 500),
  new THREE.MeshStandardMaterial({ color: 0xd8b878 })
)
ground.rotation.x = -Math.PI / 2
scene.add(ground)

// Placeholder car
const car = new THREE.Mesh(
  new THREE.BoxGeometry(2, 0.8, 4),
  new THREE.MeshStandardMaterial({ color: 0x8a1538 })
)
car.position.y = 0.4
scene.add(car)

// Keep the view correct when the window is resized
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})

// Game loop: runs about 60 times per second
function animate() {
  requestAnimationFrame(animate)
  car.rotation.y += 0.01
  renderer.render(scene, camera)
}

animate()