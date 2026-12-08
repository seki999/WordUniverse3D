import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { ExpandedSubgraph, NodePosition3D, SceneId } from '@/types/scene'
import type { RelationType, RootFamily, VerificationStatus, WordNode } from '@/types/vocabulary'
import type { StudyGroup } from '@/types/studyGroup'
import { RELATION_MAP } from '@/constants/relations'
import { ROOT_ETYMOLOGY_EXHIBITS, TOEIC_CITY_DISTRICTS } from '@/constants/morphology'
import { computeSpellingDiff } from '@/utils/linguistics'

export interface EngineCallbacks {
  onSelectWord: (wordId: string) => void
  onHoverWord?: (wordId: string | null) => void
  onSelectDistrict?: (districtId: string, topics: string[]) => void
  onSelectRootFamily?: (rootId: string) => void
  onFpsUpdate?: (fps: number) => void
}

export interface EngineSceneData {
  sceneId: SceneId
  nodes: NodePosition3D[]
  sceneEdges: Array<{
    id: string
    source: string
    target: string
    type: RelationType
    status: VerificationStatus
  }>
  rootFamilies: RootFamily[]
  affixPreview?: { prefix: string; root: string; suffix: string; matchedWord: string }
  monsterHpRatio?: number
}

interface LabelSlot {
  obj: CSS2DObject
  el: HTMLDivElement
  inUse: boolean
}

const MAX_NODES_CAPACITY = 20000

/**
 * High-performance Three.js WebGL + CSS2DRenderer engine supporting 5,000–20,000 vocabulary nodes.
 * - Uses a single InstancedMesh for all vocabulary nodes (1 draw call)
 * - Uses batched LineSegments for edges
 * - Uses LOD geometry switching & Low-Performance Compatibility Mode
 * - Uses a pooled, camera-frustum-culled CSS2D label manager (max 32 labels normal / 12 low-perf)
 */
export class UniverseEngine {
  private container: HTMLElement
  private callbacks: EngineCallbacks
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private renderer: THREE.WebGLRenderer
  private labelRenderer: CSS2DRenderer
  private controls: OrbitControls

  private lowPerformanceMode = false
  private currentSceneId: SceneId = 'word_universe'
  private instancedMesh: THREE.InstancedMesh | null = null
  private nodeList: NodePosition3D[] = []
  private nodeIndexMap = new Map<string, number>()

  private sceneEdgesLines: THREE.LineSegments | null = null
  private localEdgesLines: THREE.LineSegments | null = null
  private decorGroup = new THREE.Group()
  private landmarkLabels: CSS2DObject[] = []
  private starfield: THREE.Points | null = null

  // Selection highlight ring
  private selectionHalo: THREE.Mesh
  private selectedWordId: string | null = null
  private expandedSubgraph: ExpandedSubgraph | null = null

  // Pooled CSS2D labels for nodes
  private labelPool: LabelSlot[] = []
  private lastLabelUpdateTs = 0

  // Monster Arena animated boss refs
  private monsterGroup: THREE.Group | null = null
  private monsterShakeFrames = 0

  // Focused V2/V3 Study Group mode (fixed camera, zero auto-drift, <=15 words)
  private isFocusedGroupMode = false
  private focusedWordCaptions = new Map<string, string>()
  private focusedCameraPreset: [[number, number, number], [number, number, number]] = [
    [0, 12, 34],
    [0, 2, 0]
  ]
  private antonymPulseOrb: THREE.Mesh | null = null

  // Sound lab animated rings
  private animatedRings: THREE.Mesh[] = []

  // Affix factory block group
  private affixBlockGroup: THREE.Group | null = null

  // Camera animation target
  private flyTargetPos: THREE.Vector3 | null = null
  private flyLookAt: THREE.Vector3 | null = null

  // Raycasting
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2(-999, -999)
  private pointerDownPos = { x: 0, y: 0 }
  private hoveredIndex = -1
  private lastRaycastTs = 0

  // Loop & FPS
  private rafId = 0
  private disposed = false
  private frameCount = 0
  private fpsWindowStart = performance.now()
  private resizeObserver: ResizeObserver

  // Scratch math objects to eliminate GC churn
  private dummy = new THREE.Object3D()
  private tmpColor = new THREE.Color()
  private tmpVec = new THREE.Vector3()
  private frustum = new THREE.Frustum()
  private projScreenMatrix = new THREE.Matrix4()

  constructor(container: HTMLElement, callbacks: EngineCallbacks, lowPerformanceMode = false) {
    this.container = container
    this.callbacks = callbacks
    this.lowPerformanceMode = lowPerformanceMode

    const width = Math.max(container.clientWidth, 320)
    const height = Math.max(container.clientHeight, 240)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#ffffff')
    this.scene.fog = new THREE.FogExp2('#ffffff', 0.002)

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.5, 900)
    this.camera.position.set(0, 42, 115)

    this.renderer = new THREE.WebGLRenderer({
      antialias: !lowPerformanceMode,
      powerPreference: lowPerformanceMode ? 'low-power' : 'high-performance'
    })
    this.renderer.setPixelRatio(lowPerformanceMode ? 1 : Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height)
    this.renderer.domElement.style.display = 'block'
    container.appendChild(this.renderer.domElement)

    this.labelRenderer = new CSS2DRenderer()
    this.labelRenderer.setSize(width, height)
    this.labelRenderer.domElement.style.position = 'absolute'
    this.labelRenderer.domElement.style.top = '0'
    this.labelRenderer.domElement.style.left = '0'
    this.labelRenderer.domElement.style.pointerEvents = 'none'
    container.appendChild(this.labelRenderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.06
    this.controls.maxDistance = 360
    this.controls.minDistance = 4

    // Lighting
    const ambient = new THREE.AmbientLight(0xdbeafe, 0.85)
    this.scene.add(ambient)
    const dirLight1 = new THREE.DirectionalLight(0x93c5fd, 1.15)
    dirLight1.position.set(60, 90, 60)
    this.scene.add(dirLight1)
    const dirLight2 = new THREE.DirectionalLight(0xf472b6, 0.55)
    dirLight2.position.set(-70, -30, -50)
    this.scene.add(dirLight2)

    this.scene.add(this.decorGroup)

    // Selection halo
    const haloGeo = new THREE.RingGeometry(1.6, 2.25, 28)
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9
    })
    this.selectionHalo = new THREE.Mesh(haloGeo, haloMat)
    this.selectionHalo.visible = false
    this.scene.add(this.selectionHalo)

    this.buildStarfield()
    this.initLabelPool()
    this.rebuildInstancedMesh()

    // Pointer events
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown)
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp)
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove)

    this.resizeObserver = new ResizeObserver(() => this.handleResize())
    this.resizeObserver.observe(this.container)

    this.animate()
  }

  private buildStarfield() {
    if (this.starfield) {
      this.scene.remove(this.starfield)
      this.starfield.geometry.dispose()
      ;(this.starfield.material as THREE.Material).dispose()
      this.starfield = null
    }
    const count = this.lowPerformanceMode ? 450 : 1800
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 180 + Math.random() * 240
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.cos(phi)
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const mat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: this.lowPerformanceMode ? 1.1 : 1.4,
      transparent: true,
      opacity: 0.5
    })
    this.starfield = new THREE.Points(geo, mat)
    this.scene.add(this.starfield)
  }

  private initLabelPool() {
    const poolSize = 36
    for (let i = 0; i < poolSize; i++) {
      const el = document.createElement('div')
      el.className = 'wu-3d-label'
      el.style.display = 'none'
      const obj = new CSS2DObject(el)
      obj.visible = false
      this.scene.add(obj)
      this.labelPool.push({ obj, el, inUse: false })
    }
  }

  private rebuildInstancedMesh() {
    if (this.instancedMesh) {
      this.scene.remove(this.instancedMesh)
      this.instancedMesh.geometry.dispose()
      ;(this.instancedMesh.material as THREE.Material).dispose()
    }
    // LOD geometry: lightweight octahedron in low-perf mode, smooth sphere in normal mode
    const geo = this.lowPerformanceMode
      ? new THREE.OctahedronGeometry(0.95, 1)
      : new THREE.SphereGeometry(0.95, 14, 10)
    const mat = this.lowPerformanceMode
      ? new THREE.MeshBasicMaterial({ color: 0xffffff })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.35,
          metalness: 0.15
        })

    this.instancedMesh = new THREE.InstancedMesh(geo, mat, MAX_NODES_CAPACITY)
    this.instancedMesh.count = 0
    this.instancedMesh.frustumCulled = false
    this.scene.add(this.instancedMesh)
  }

  public setLowPerformanceMode(enabled: boolean) {
    if (this.lowPerformanceMode === enabled) return
    this.lowPerformanceMode = enabled
    this.renderer.setPixelRatio(enabled ? 1 : Math.min(window.devicePixelRatio || 1, 2))
    this.buildStarfield()
    this.rebuildInstancedMesh()
    this.applyNodeInstances()
    this.updateVisibleLabels(true)
  }

  public loadSceneData(data: EngineSceneData) {
    this.isFocusedGroupMode = false
    this.antonymPulseOrb = null
    if (this.starfield) this.starfield.visible = true
    const sceneChanged = this.currentSceneId !== data.sceneId
    this.currentSceneId = data.sceneId
    this.nodeList = data.nodes.slice(0, MAX_NODES_CAPACITY)
    this.nodeIndexMap.clear()
    this.nodeList.forEach((n, idx) => this.nodeIndexMap.set(n.id, idx))

    this.applyNodeInstances()
    this.buildBatchedEdges('scene', data.sceneEdges)
    this.buildSceneDecor(data)

    if (sceneChanged) {
      this.resetCameraForScene(data.sceneId)
    }
    this.updateSelectionVisuals()
    this.updateVisibleLabels(true)
  }

  /**
   * V2 Focused Study Group Renderer:
   * - Strictly displays ONLY the 2–15 words in the current group (zero clutter)
   * - Fixed camera by default (zero auto-rotation, zero auto-drift)
   * - Dedicated non-overlapping 3D spatial scene per learning category
   */
  public loadFocusedGroup(
    group: StudyGroup,
    wordMap: Map<string, WordNode>,
    selectedWordId: string | null = null
  ) {
    this.isFocusedGroupMode = true
    this.selectedWordId = selectedWordId || group.wordIds[0] || null
    this.expandedSubgraph = null
    this.antonymPulseOrb = null
    if (this.starfield) this.starfield.visible = false

    this.disposeGroupChildren(this.decorGroup)
    this.landmarkLabels = []
    this.animatedRings = []
    this.monsterGroup = null
    this.affixBlockGroup = null
    this.buildBatchedEdges('local', [])

    const normalizePosGroup = (p?: string) => {
      const s = (p || '').trim().toLowerCase()
      if (s === 'vt.' || s === 'vi.' || s === 'v.') return 'v.'
      if (s === 'a.' || s === 'adj.') return 'adj.'
      return s
    }
    const targetPos = normalizePosGroup(group.focusMeta?.targetPos)

    const wordIds = group.wordIds.slice(0, 15)
    this.focusedWordCaptions.clear()
    for (const wid of wordIds) {
      const wn = wordMap.get(wid)
      // Priority 1: explicit contextual group gloss computed for the group's exact POS (e.g. desert -> 遗弃 inside abandon v. group!)
      let shortZh = group.focusMeta?.wordGlosses?.[wid] || ''
      if (!shortZh && wn?.senses?.length) {
        const matchedSense = targetPos
          ? wn.senses.find((s) => normalizePosGroup(s.pos) === targetPos) || wn.senses[0]
          : wn.senses[0]
        shortZh =
          matchedSense?.meaningZh
            ?.replace(/^(?:\([a-zA-Z][^)]*\)\s*)+/, '')
            ?.replace(/^\[[^\]]+\]\s*/, '')
            ?.split(/[；;，,。]/)[0]
            ?.trim()
            ?.slice(0, 12) || ''
      }
      const ipa = wn?.phoneticUS || wn?.phoneticUK || ''
      this.focusedWordCaptions.set(
        wid,
        shortZh ? `${wid} · ${shortZh}` : ipa ? `${wid} ${ipa}` : wid
      )
    }
    const nodes: NodePosition3D[] = []
    const edges: Array<{ source: string; target: string; type: RelationType }> = []
    const cat = group.category

    // Subtle light studio floor grid for clean spatial grounding
    const baseGrid = new THREE.GridHelper(64, 16, 0xcbd5e1, 0xf1f5f9)
    baseGrid.position.y = -2.5
    this.decorGroup.add(baseGrid)

    if (cat === 'synonym') {
      // Center meaning sphere + surrounding clean wide ring (3–8 words) with elevated non-overlapping center label
      const centerOrb = new THREE.Mesh(
        new THREE.SphereGeometry(1.9, 24, 18),
        new THREE.MeshStandardMaterial({ color: 0x16a34a, transparent: true, opacity: 0.22 })
      )
      centerOrb.position.set(0, 2.2, 0)
      this.decorGroup.add(centerOrb)
      this.decorGroup.add(
        this.createLandmarkLabel(
          `🌿 核心义项: ${group.focusMeta?.centerLabel || group.titleZh}`,
          0,
          7.6,
          0,
          'wu-landmark-highlight'
        )
      )

      const ringR = Math.max(9.5, Math.min(15, wordIds.length * 1.95))
      wordIds.forEach((id, i) => {
        const angle = (i / Math.max(wordIds.length, 1)) * Math.PI * 2 - Math.PI / 2
        const x = Math.cos(angle) * ringR
        const z = Math.sin(angle) * ringR * 0.65
        const y = 1.8 + (i % 2 === 0 ? 1.0 : -0.8)
        nodes.push({ id, x, y, z, size: 1.45, color: i === 0 ? '#15803d' : '#22c55e', clusterKey: cat, degree: 1 })
        const spokeGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 2.2, 0),
          new THREE.Vector3(x, y, z)
        ])
        this.decorGroup.add(
          new THREE.Line(spokeGeo, new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.55 }))
        )
      })
      const camZ = wordIds.length <= 4 ? 20 : 26
      this.focusedCameraPreset = [[0, wordIds.length <= 4 ? 10.5 : 13.5, camZ], [0, 2.8, 0]]
    } else if (cat === 'antonym') {
      // Left vs Right stereoscopic polarity pedestals (strictly 2 words) + opposing motion orb
      const leftId = wordIds[0]
      const rightId = wordIds[1]
      if (leftId) {
        nodes.push({ id: leftId, x: -10.5, y: 3.2, z: 0, size: 1.9, color: '#0284c7', clusterKey: 'left', degree: 1 })
        const pedL = new THREE.Mesh(
          new THREE.CylinderGeometry(3.2, 3.8, 1.4, 24),
          new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.4 })
        )
        pedL.position.set(-10.5, -1.8, 0)
        this.decorGroup.add(pedL)
        this.decorGroup.add(this.createLandmarkLabel('◀ 正向 / 极点 A', -10.5, -0.4, 0, 'wu-landmark-pill'))
      }
      if (rightId) {
        nodes.push({ id: rightId, x: 10.5, y: 3.2, z: 0, size: 1.9, color: '#dc2626', clusterKey: 'right', degree: 1 })
        const pedR = new THREE.Mesh(
          new THREE.CylinderGeometry(3.2, 3.8, 1.4, 24),
          new THREE.MeshStandardMaterial({ color: 0xfee2e2, roughness: 0.4 })
        )
        pedR.position.set(10.5, -1.8, 0)
        this.decorGroup.add(pedR)
        this.decorGroup.add(this.createLandmarkLabel('对立 / 极点 B ▶', 10.5, -0.4, 0, 'wu-landmark-pill'))
      }
      if (leftId && rightId) {
        edges.push({ source: leftId, target: rightId, type: 'antonym' })
        // Animated opposing tension pulse orb
        this.antonymPulseOrb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.75, 0),
          new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b })
        )
        this.antonymPulseOrb.position.set(0, 3.2, 0)
        this.decorGroup.add(this.antonymPulseOrb)
        this.decorGroup.add(this.createLandmarkLabel('⚖️ 反义对立', 0, 5.4, 0, 'wu-landmark-boss'))
      }
      this.focusedCameraPreset = [[0, 6.2, 20], [0, 2.5, 0]]
    } else if (cat === 'root_affix') {
      // Single stately 3D tree: trunk = root, branches = affixes, fruits = words (5–12)
      // Arranged in a clean front-facing fan (2 arched tiers) so zero labels overlap!
      const rootLabel = group.focusMeta?.rootId || group.titleZh
      const rootMeaning = group.focusMeta?.rootMeaningZh || ''
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.9, 8.5, 16),
        new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 })
      )
      trunk.position.set(0, 1.75, 0)
      this.decorGroup.add(trunk)

      const canopy = new THREE.Mesh(
        new THREE.DodecahedronGeometry(10.5, 1),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, transparent: true, opacity: 0.12 })
      )
      canopy.position.set(0, 10.5, -1.5)
      this.decorGroup.add(canopy)
      this.decorGroup.add(
        this.createLandmarkLabel(`🌳 词根 -${rootLabel}-「${rootMeaning}」`, 0, 0.2, 2.2, 'wu-landmark-root')
      )

      const maxPerRow = Math.min(6, Math.ceil(wordIds.length / 2))
      wordIds.forEach((id, i) => {
        const tier = Math.floor(i / maxPerRow)
        const countInTier = tier === 0 ? maxPerRow : wordIds.length - maxPerRow
        const idxInTier = i % maxPerRow
        const frac = countInTier === 1 ? 0 : idxInTier / (countInTier - 1) - 0.5
        const span = Math.max(18, countInTier * 5.6)
        const x = frac * span
        const archLift = (1 - Math.abs(frac) * 1.4) * 2.4
        const y = (tier === 0 ? 7.8 : 13.4) + archLift
        const z = tier === 0 ? 2.2 - Math.abs(frac) * 3 : -2.6 - Math.abs(frac) * 2
        nodes.push({ id, x, y, z, size: 1.22, color: '#ea580c', clusterKey: rootLabel, degree: 1 })

        // Draw 3D branch from trunk top to fruit word
        const branchGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 5.8, 0),
          new THREE.Vector3(x, y, z)
        ])
        this.decorGroup.add(
          new THREE.Line(branchGeo, new THREE.LineBasicMaterial({ color: 0xb45309, transparent: true, opacity: 0.55 }))
        )
      })
      this.focusedCameraPreset = [[0, 11, 28], [0, 8.2, 0]]
    } else if (cat === 'etymology') {
      // Historical horizontal timeline pillars (PIE -> Latin -> Middle English -> Modern English)
      const exhibit = group.focusMeta?.rootId ? ROOT_ETYMOLOGY_EXHIBITS[group.focusMeta.rootId] : null
      const stages = exhibit?.stages || [
        { era: '古代语源', language: 'Origin', form: group.focusMeta?.rootId || 'Root', gloss: '原始词根' },
        { era: '现代英语', language: 'Modern English', form: wordIds.slice(0, 3).join(', '), gloss: '当代派生词' }
      ]
      const spine = new THREE.Mesh(
        new THREE.BoxGeometry(28, 0.35, 1.2),
        new THREE.MeshStandardMaterial({ color: 0xd97706 })
      )
      spine.position.set(0, -1.8, -5)
      this.decorGroup.add(spine)

      stages.forEach((st, si) => {
        const sx = (si - (stages.length - 1) / 2) * 9.5
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.9, 1.1, 4.2 + si * 0.8, 12),
          new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 })
        )
        pillar.position.set(sx, (4.2 + si * 0.8) / 2 - 2.2, -5)
        this.decorGroup.add(pillar)
        this.decorGroup.add(
          this.createLandmarkLabel(`${st.language}: ${st.form} (${st.gloss})`, sx, 3.2 + si * 0.8, -5, 'wu-landmark-pill')
        )
      })

      wordIds.forEach((id, i) => {
        const row = Math.floor(i / 6)
        const col = i % 6
        const countRow = Math.min(6, wordIds.length - row * 6)
        const x = (col - (countRow - 1) / 2) * 5.2
        const y = 1.6 + row * 2.8
        const z = 4.5 + row * 3.8
        nodes.push({ id, x, y, z, size: 1.2, color: '#b45309', clusterKey: cat, degree: 1 })
      })
      this.focusedCameraPreset = [[0, 12, 30], [0, 2, 0]]
    } else if (cat === 'spelling_confusable') {
      // Side-by-side 3D standing comparison slabs with highlighted differing letters
      const anchor = wordIds[0] || ''
      const spacing = 9.2
      wordIds.forEach((id, i) => {
        const x = (i - (wordIds.length - 1) / 2) * spacing
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(6.8, 4.2, 0.8),
          new THREE.MeshStandardMaterial({ color: 0xf3e8ff, roughness: 0.35 })
        )
        slab.position.set(x, 2.2, 0)
        this.decorGroup.add(slab)
        const edgeWire = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(6.8, 4.2, 0.8)),
          new THREE.LineBasicMaterial({ color: 0x9333ea })
        )
        edgeWire.position.set(x, 2.2, 0)
        this.decorGroup.add(edgeWire)

        nodes.push({ id, x, y: 5.2, z: 0, size: 1.15, color: '#9333ea', clusterKey: cat, degree: 1 })

        // Highlight differing letters directly on the 3D slab using clickable CSS2DObject
        const el = document.createElement('div')
        el.className = 'wu-3d-spelling-card'
        el.style.pointerEvents = 'auto'
        el.style.cursor = 'pointer'
        el.onclick = (ev) => {
          ev.stopPropagation()
          this.callbacks.onSelectWord(id)
        }
        if (i === 0 && wordIds[1]) {
          const diff = computeSpellingDiff(id, wordIds[1])
          el.innerHTML = diff.sourceTokens
            .map((t) => `<span class="wu-sc-${t.status}">${t.char}</span>`)
            .join('')
        } else if (anchor && id !== anchor) {
          const diff = computeSpellingDiff(anchor, id)
          el.innerHTML = diff.targetTokens
            .map((t) => `<span class="wu-sc-${t.status}">${t.char}</span>`)
            .join('')
        } else {
          el.textContent = id
        }
        const slabLbl = new CSS2DObject(el)
        slabLbl.position.set(x, 2.2, 0.6)
        this.landmarkLabels.push(slabLbl)
        this.decorGroup.add(slabLbl)
      })
      for (let i = 1; i < wordIds.length; i++) {
        edges.push({ source: wordIds[0], target: wordIds[i], type: 'spelling_similar' })
      }
      this.focusedCameraPreset = [[0, 6, Math.max(22, wordIds.length * 7.5)], [0, 2.5, 0]]
    } else if (cat === 'derivation') {
      // Hierarchical 3D derivation tree: base word at top, derived POS branches below
      const baseId = wordIds[0]
      if (baseId) {
        nodes.push({ id: baseId, x: 0, y: 8.5, z: 0, size: 1.7, color: '#0891b2', clusterKey: 'base', degree: wordIds.length - 1 })
        const derived = wordIds.slice(1)
        const span = Math.max(14, derived.length * 4.8)
        derived.forEach((id, i) => {
          const x = derived.length === 1 ? 0 : (i / (derived.length - 1) - 0.5) * span
          const y = 2.0 + (i % 2) * 1.4
          const z = (i % 2 === 0 ? 1 : -1) * 2.5
          nodes.push({ id, x, y, z, size: 1.25, color: '#06b6d4', clusterKey: 'derived', degree: 1 })
          edges.push({ source: baseId, target: id, type: 'derivation' })
        })
      }
      this.focusedCameraPreset = [[0, 10, 26], [0, 4.8, 0]]
    } else if (cat === 'polysemy') {
      // Central polysemous word surrounded by distinct real sense portals
      const mainId = wordIds[0]
      const w = mainId ? wordMap.get(mainId) : null
      if (mainId) {
        nodes.push({ id: mainId, x: 0, y: 3, z: 0, size: 1.9, color: '#db2777', clusterKey: 'poly', degree: w?.senses.length || 1 })
        const senses = w?.senses || []
        senses.forEach((s, si) => {
          const angle = (si / Math.max(senses.length, 1)) * Math.PI * 2 - Math.PI / 2
          const px = Math.cos(angle) * 11
          const pz = Math.sin(angle) * 8.5
          const portal = new THREE.Mesh(
            new THREE.TorusGeometry(2.6, 0.22, 12, 32),
            new THREE.MeshStandardMaterial({ color: 0xdb2777 })
          )
          portal.position.set(px, 3, pz)
          portal.lookAt(0, 3, 0)
          this.decorGroup.add(portal)
          this.decorGroup.add(
            this.createLandmarkLabel(`义项${si + 1}: ${s.pos} ${s.meaningZh}`, px, 6.4, pz, 'wu-landmark-pill')
          )
        })
      }
      this.focusedCameraPreset = [[0, 13, 26], [0, 3, 0]]
    } else if (cat === 'toeic_business') {
      // Specific architectural room frame for the TOEIC business district (10–15 words in 2 crisp rows)
      const dist = TOEIC_CITY_DISTRICTS.find((d) => d.id === group.focusMeta?.districtId) || TOEIC_CITY_DISTRICTS[0]
      const roomWire = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(34, 14, 18)),
        new THREE.LineBasicMaterial({ color: dist.color, transparent: true, opacity: 0.7 })
      )
      roomWire.position.set(0, 4.5, 0)
      this.decorGroup.add(roomWire)
      this.decorGroup.add(
        this.createLandmarkLabel(`${dist.icon} ${dist.nameZh} · ${group.titleZh}`, 0, 12.2, -7, 'wu-landmark-city')
      )

      const cols = Math.ceil(wordIds.length / 2)
      wordIds.forEach((id, i) => {
        const row = Math.floor(i / cols)
        const col = i % cols
        const countRow = row === 0 ? cols : wordIds.length - cols
        const x = (col - (countRow - 1) / 2) * 5.4
        const y = row === 0 ? 6.2 : 1.8
        const z = row === 0 ? -3.2 : 3.8
        nodes.push({ id, x, y, z, size: 1.18, color: dist.color, clusterKey: dist.id, degree: 1 })
      })
      this.focusedCameraPreset = [[0, 11, 32], [0, 4.2, 0]]
    } else {
      // Clean 1-row (<=4 words) or 2-row amphitheater layout with generous horizontal spacing
      const isSmall = wordIds.length <= 4
      const cols = isSmall ? wordIds.length : Math.min(5, Math.max(2, Math.ceil(wordIds.length / 2)))
      const xSpacing = isSmall ? 10.5 : 7.2
      wordIds.forEach((id, i) => {
        const row = isSmall ? 0 : Math.floor(i / cols)
        const col = isSmall ? i : i % cols
        const countRow = isSmall ? wordIds.length : Math.min(cols, wordIds.length - row * cols)
        const x = (col - (countRow - 1) / 2) * xSpacing
        const y = isSmall ? 3.2 : row === 0 ? 5.6 : 1.0
        const z = isSmall ? 0 : row === 0 ? -3.4 : 3.8
        const color =
          cat === 'mistake_review'
            ? '#e11d48'
            : cat === 'sound_confusable' || cat === 'homophone'
              ? '#2563eb'
              : cat === 'collocation_phrase'
                ? '#0d9488'
                : '#0284c7'
        nodes.push({ id, x, y, z, size: 1.25, color, clusterKey: cat, degree: 1 })
      })
      if (cat === 'sound_confusable' || cat === 'homophone') {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(9.5, 0.14, 10, 64),
          new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.4 })
        )
        ring.rotation.x = Math.PI / 2
        ring.position.y = -1.6
        this.decorGroup.add(ring)
      }
      this.focusedCameraPreset = [[0, 8.5, isSmall ? 18 : 23], [0, 2.8, 0]]
    }

    this.nodeList = nodes
    this.nodeIndexMap.clear()
    this.nodeList.forEach((n, idx) => this.nodeIndexMap.set(n.id, idx))

    this.applyNodeInstances()
    this.buildBatchedEdges('scene', edges)
    this.resetFocusedCamera()
    this.updateSelectionVisuals()
    this.updateVisibleLabels(true)
  }

  public selectFocusedWord(wordId: string, centerCamera = false) {
    this.selectedWordId = wordId
    this.applyNodeInstances()
    this.updateSelectionVisuals()
    this.updateVisibleLabels(true)
    if (centerCamera) {
      const idx = this.nodeIndexMap.get(wordId)
      if (idx !== undefined) {
        const n = this.nodeList[idx]
        const target = new THREE.Vector3(n.x, n.y, n.z)
        // Smoothly glide camera focus onto the clicked 3D sphere while staying cleanly inside the 3D view
        const offset = this.camera.position.clone().sub(this.controls.target)
        const desiredDist = Math.min(Math.max(offset.length(), 11), 16)
        if (offset.lengthSq() < 0.01) offset.set(0, 0.45, 1)
        offset.normalize().multiplyScalar(desiredDist)
        this.flyLookAt = target
        this.flyTargetPos = target.clone().add(offset)
      }
    }
  }

  public resetFocusedCamera() {
    this.flyTargetPos = null
    this.flyLookAt = null
    const [pos, target] = this.focusedCameraPreset
    this.camera.position.set(...pos)
    this.controls.target.set(...target)
    this.controls.update()
  }

  private applyNodeInstances() {
    if (!this.instancedMesh) return
    const expandedSet = this.expandedSubgraph ? new Set(this.expandedSubgraph.nodeIds) : null
    const count = this.nodeList.length
    this.instancedMesh.count = count

    for (let i = 0; i < count; i++) {
      const n = this.nodeList[i]
      const isSelected = n.id === this.selectedWordId
      const isExpanded = expandedSet ? expandedSet.has(n.id) : false
      const scale = isSelected ? n.size * 1.85 : isExpanded ? n.size * 1.28 : n.size

      this.dummy.position.set(n.x, n.y, n.z)
      this.dummy.scale.setScalar(scale)
      this.dummy.updateMatrix()
      this.instancedMesh.setMatrixAt(i, this.dummy.matrix)

      this.tmpColor.set(n.color)
      if (expandedSet && !isExpanded && this.currentSceneId === 'word_universe') {
        // Softly fade unrelated background nodes toward light slate when a local 1-3 hop subgraph is expanded
        this.tmpColor.lerp(new THREE.Color('#e2e8f0'), 0.72)
      }
      if (isSelected) {
        this.tmpColor.set('#0284c7')
      }
      this.instancedMesh.setColorAt(i, this.tmpColor)
    }
    this.instancedMesh.instanceMatrix.needsUpdate = true
    if (this.instancedMesh.instanceColor) this.instancedMesh.instanceColor.needsUpdate = true
    // Recompute bounding sphere & box after EVERY instance update so raycasting works on ALL spheres in ALL scenes!
    if (count > 0) {
      this.instancedMesh.computeBoundingSphere()
      this.instancedMesh.computeBoundingBox()
    }
  }

  private buildBatchedEdges(
    kind: 'scene' | 'local',
    edges: Array<{ source: string; target: string; type: RelationType }>
  ) {
    const existing = kind === 'scene' ? this.sceneEdgesLines : this.localEdgesLines
    if (existing) {
      this.scene.remove(existing)
      existing.geometry.dispose()
      ;(existing.material as THREE.Material).dispose()
      if (kind === 'scene') this.sceneEdgesLines = null
      else this.localEdgesLines = null
    }

    if (!edges.length) return
    const cap = this.lowPerformanceMode ? Math.min(edges.length, 450) : Math.min(edges.length, 2400)
    const positions = new Float32Array(cap * 6)
    const colors = new Float32Array(cap * 6)
    let written = 0

    for (let i = 0; i < edges.length && written < cap; i++) {
      const e = edges[i]
      const sIdx = this.nodeIndexMap.get(e.source)
      const tIdx = this.nodeIndexMap.get(e.target)
      if (sIdx === undefined || tIdx === undefined) continue
      const s = this.nodeList[sIdx]
      const t = this.nodeList[tIdx]
      const relColor = RELATION_MAP[e.type]?.color || '#94a3b8'
      this.tmpColor.set(relColor)

      const offset = written * 6
      positions[offset] = s.x
      positions[offset + 1] = s.y
      positions[offset + 2] = s.z
      positions[offset + 3] = t.x
      positions[offset + 4] = t.y
      positions[offset + 5] = t.z

      colors[offset] = this.tmpColor.r
      colors[offset + 1] = this.tmpColor.g
      colors[offset + 2] = this.tmpColor.b
      colors[offset + 3] = this.tmpColor.r
      colors[offset + 4] = this.tmpColor.g
      colors[offset + 5] = this.tmpColor.b
      written++
    }

    if (written === 0) return
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, written * 6), 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors.subarray(0, written * 6), 3))

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: kind === 'local' ? 0.95 : 0.55
    })
    const lines = new THREE.LineSegments(geo, mat)
    this.scene.add(lines)
    if (kind === 'scene') this.sceneEdgesLines = lines
    else this.localEdgesLines = lines
  }

  public setExpandedSubgraph(subgraph: ExpandedSubgraph | null) {
    this.expandedSubgraph = subgraph
    this.selectedWordId = subgraph?.centerId || null
    this.applyNodeInstances()
    this.buildBatchedEdges('local', subgraph ? subgraph.edges : [])
    this.updateSelectionVisuals()
    this.updateVisibleLabels(true)
  }

  public focusWord(wordId: string) {
    this.selectedWordId = wordId
    const idx = this.nodeIndexMap.get(wordId)
    if (idx !== undefined) {
      const n = this.nodeList[idx]
      const target = new THREE.Vector3(n.x, n.y, n.z)
      const dir = this.camera.position.clone().sub(this.controls.target).normalize()
      if (dir.lengthSq() < 0.001) dir.set(0, 0.35, 1).normalize()
      this.flyLookAt = target
      this.flyTargetPos = target.clone().add(dir.multiplyScalar(28)).add(new THREE.Vector3(0, 6, 0))
    }
    this.updateSelectionVisuals()
    this.updateVisibleLabels(true)
  }

  public focusPosition(x: number, y: number, z: number, distance = 34) {
    const target = new THREE.Vector3(x, y, z)
    this.flyLookAt = target
    this.flyTargetPos = new THREE.Vector3(x + distance * 0.55, y + distance * 0.55, z + distance * 0.8)
  }

  public triggerMonsterHit(hpRatio: number) {
    this.monsterShakeFrames = 18
    if (this.monsterGroup) {
      const clamped = Math.max(0.25, hpRatio)
      this.monsterGroup.scale.setScalar(0.55 + clamped * 0.7)
    }
  }

  public updateAffixBlocks(prefix: string, root: string, suffix: string, matchedWord: string) {
    if (this.currentSceneId !== 'affix_factory') return
    if (this.affixBlockGroup) {
      this.disposeGroupChildren(this.affixBlockGroup)
      this.decorGroup.remove(this.affixBlockGroup)
    }
    this.affixBlockGroup = new THREE.Group()
    this.affixBlockGroup.position.set(0, 11, 24)

    const blocks: Array<{ text: string; color: number; x: number; label: string }> = [
      { text: prefix || '(无前缀)', color: 0x3b82f6, x: -7, label: '前缀 Prefix' },
      { text: root || '(词根/词干)', color: 0xf97316, x: 0, label: '词根 Root' },
      { text: suffix || '(无后缀)', color: 0x06b6d4, x: 7, label: '后缀 Suffix' }
    ]

    for (const b of blocks) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(5.2, 3.2, 3.2),
        new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.3, metalness: 0.25 })
      )
      mesh.position.set(b.x, 0, 0)
      this.affixBlockGroup.add(mesh)
      const lbl = this.createLandmarkLabel(`${b.label}: ${b.text}`, b.x, 2.7, 0, 'wu-landmark-pill')
      this.affixBlockGroup.add(lbl)
    }

    if (matchedWord) {
      const resLbl = this.createLandmarkLabel(`拼装结果 → ${matchedWord}`, 0, -3.2, 0, 'wu-landmark-highlight')
      this.affixBlockGroup.add(resLbl)
    }
    this.decorGroup.add(this.affixBlockGroup)
  }

  private updateSelectionVisuals() {
    if (!this.selectedWordId) {
      this.selectionHalo.visible = false
      return
    }
    const idx = this.nodeIndexMap.get(this.selectedWordId)
    if (idx === undefined) {
      this.selectionHalo.visible = false
      return
    }
    const n = this.nodeList[idx]
    this.selectionHalo.position.set(n.x, n.y, n.z)
    this.selectionHalo.scale.setScalar(Math.max(1.2, n.size * 1.15))
    this.selectionHalo.visible = true
  }

  private disposeGroupChildren(group: THREE.Object3D) {
    while (group.children.length > 0) {
      const child = group.children[0]
      group.remove(child)
      if (child instanceof CSS2DObject) {
        child.element?.remove()
      }
      if (child.children?.length) {
        this.disposeGroupChildren(child)
      }
      if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose()
      const mat = (child as THREE.Mesh).material
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else if (mat) mat.dispose()
    }
  }

  private createLandmarkLabel(text: string, x: number, y: number, z: number, className = 'wu-landmark'): CSS2DObject {
    const el = document.createElement('div')
    el.className = className
    el.textContent = text
    const obj = new CSS2DObject(el)
    obj.position.set(x, y, z)
    this.landmarkLabels.push(obj)
    return obj
  }

  private buildSceneDecor(data: EngineSceneData) {
    this.disposeGroupChildren(this.decorGroup)
    this.landmarkLabels = []
    this.animatedRings = []
    this.monsterGroup = null
    this.affixBlockGroup = null

    const sid = data.sceneId

    if (sid === 'word_universe') {
      // Subtle galactic orbital rings
      for (const radius of [32, 56, 86]) {
        const ringGeo = new THREE.RingGeometry(radius - 0.15, radius + 0.15, 72)
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xcbd5e1,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65
        })
        const ring = new THREE.Mesh(ringGeo, ringMat)
        ring.rotation.x = Math.PI / 2
        this.decorGroup.add(ring)
      }
    } else if (sid === 'synonym_galaxy') {
      for (const r of [18, 36, 56]) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(r - 0.25, r + 0.25, 64),
          new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.22 })
        )
        ring.rotation.x = Math.PI / 2
        this.decorGroup.add(ring)
      }
    } else if (sid === 'antonym_world') {
      // Twin opposing crystal poles
      const leftPole = new THREE.Mesh(
        new THREE.IcosahedronGeometry(5.5, 1),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, wireframe: true })
      )
      leftPole.position.set(-28, 0, 0)
      this.decorGroup.add(leftPole)
      this.decorGroup.add(this.createLandmarkLabel('正向 / 极点 A', -28, 8.5, 0, 'wu-landmark-pill'))

      const rightPole = new THREE.Mesh(
        new THREE.IcosahedronGeometry(5.5, 1),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, wireframe: true })
      )
      rightPole.position.set(28, 0, 0)
      this.decorGroup.add(rightPole)
      this.decorGroup.add(this.createLandmarkLabel('对立 / 极点 B', 28, 8.5, 0, 'wu-landmark-pill'))

      const divider = new THREE.Mesh(
        new THREE.PlaneGeometry(0.4, 52),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
      )
      this.decorGroup.add(divider)
    } else if (sid === 'root_forest') {
      // Forest meadow grid + procedural trunks and canopies for each root family
      const grid = new THREE.GridHelper(130, 26, 0x86efac, 0xe2e8f0)
      this.decorGroup.add(grid)

      const families = data.rootFamilies
      const cols = Math.ceil(Math.sqrt(Math.max(families.length, 1)))
      const spacing = 26
      families.forEach((rf, fi) => {
        const row = Math.floor(fi / cols)
        const col = fi % cols
        const tx = (col - (cols - 1) / 2) * spacing
        const tz = (row - (Math.ceil(families.length / cols) - 1) / 2) * spacing

        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 1.45, 9.5, 10),
          new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
        )
        trunk.position.set(tx, 4.75, tz)
        this.decorGroup.add(trunk)

        const canopy = new THREE.Mesh(
          new THREE.DodecahedronGeometry(6.8, 1),
          new THREE.MeshStandardMaterial({
            color: 0x15803d,
            transparent: true,
            opacity: 0.22,
            wireframe: this.lowPerformanceMode
          })
        )
        canopy.position.set(tx, 10.5, tz)
        this.decorGroup.add(canopy)

        const lbl = this.createLandmarkLabel(
          `🌳 ${rf.id}「${rf.meaningZh}」(${rf.members.length}词)`,
          tx,
          1.4,
          tz,
          'wu-landmark-root'
        )
        lbl.element.style.pointerEvents = 'auto'
        lbl.element.style.cursor = 'pointer'
        lbl.element.onclick = () => {
          this.focusPosition(tx, 9, tz, 24)
          this.callbacks.onSelectRootFamily?.(rf.id)
        }
        this.decorGroup.add(lbl)
      })
    } else if (sid === 'affix_factory') {
      const floor = new THREE.GridHelper(120, 24, 0x7dd3fc, 0xe2e8f0)
      this.decorGroup.add(floor)
      const laneLabels: Array<[string, number]> = [
        ['前缀车间 Prefix', -26],
        ['复合构词产线 Prefix+Root+Suffix', 0],
        ['后缀车间 Suffix', 26]
      ]
      for (const [title, x] of laneLabels) {
        this.decorGroup.add(this.createLandmarkLabel(title, x, 13, -18, 'wu-landmark-pill'))
      }
      if (data.affixPreview) {
        this.updateAffixBlocks(
          data.affixPreview.prefix,
          data.affixPreview.root,
          data.affixPreview.suffix,
          data.affixPreview.matchedWord
        )
      }
    } else if (sid === 'etymology_museum') {
      const floor = new THREE.GridHelper(140, 28, 0xfcd34d, 0xe2e8f0)
      this.decorGroup.add(floor)
      // Central timeline spine
      const spine = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.35, 115),
        new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0x78350f })
      )
      spine.position.set(0, 0.2, 0)
      this.decorGroup.add(spine)

      data.rootFamilies.forEach((rf, fi) => {
        const side = fi % 2 === 0 ? -1 : 1
        const hallZ = (Math.floor(fi / 2) - data.rootFamilies.length / 4) * 18
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.3, 10, 12),
          new THREE.MeshStandardMaterial({ color: 0x451a03, metalness: 0.2, roughness: 0.5 })
        )
        pillar.position.set(side * 8.5, 5, hallZ)
        this.decorGroup.add(pillar)

        const lbl = this.createLandmarkLabel(`🏛️ 词源展柜: ${rf.id} (${rf.meaningZh})`, side * 8.5, 11, hallZ, 'wu-landmark-pill')
        lbl.element.style.pointerEvents = 'auto'
        lbl.element.style.cursor = 'pointer'
        lbl.element.onclick = () => {
          this.focusPosition(side * 14, 5, hallZ, 22)
          this.callbacks.onSelectRootFamily?.(rf.id)
        }
        this.decorGroup.add(lbl)
      })
    } else if (sid === 'spelling_maze') {
      const grid = new THREE.GridHelper(130, 26, 0xc084fc, 0xe2e8f0)
      grid.position.y = -4
      this.decorGroup.add(grid)
      // Decorative translucent maze corridors
      const wallMat = new THREE.MeshBasicMaterial({
        color: 0x7e22ce,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide
      })
      for (let i = -3; i <= 3; i++) {
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(110, 4.5), wallMat)
        wall.position.set(0, -1.75, i * 16)
        this.decorGroup.add(wall)
      }
    } else if (sid === 'sound_lab') {
      // Concentric glowing acoustic waveform rings
      for (let r = 1; r <= 7; r++) {
        const torus = new THREE.Mesh(
          new THREE.TorusGeometry(r * 11, 0.16, 10, 72),
          new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.35 })
        )
        torus.rotation.x = Math.PI / 2
        this.decorGroup.add(torus)
        this.animatedRings.push(torus)
      }
      this.decorGroup.add(this.createLandmarkLabel('🔊 声音实验室声波中心', 0, 4.5, 0, 'wu-landmark-pill'))
    } else if (sid === 'word_evolution') {
      // Double-helix guide rings
      for (let i = -3; i <= 3; i++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(22, 0.14, 8, 64),
          new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.2 })
        )
        ring.rotation.x = Math.PI / 2
        ring.position.y = i * 16
        this.decorGroup.add(ring)
      }
    } else if (sid === 'polysemy_portal') {
      // 6 dimensional torus portals around origin
      const portalColors = [0xec4899, 0x38bdf8, 0x22c55e, 0xf59e0b, 0xa855f7, 0x06b6d4]
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2
        const torus = new THREE.Mesh(
          new THREE.TorusGeometry(4.2, 0.25, 12, 36),
          new THREE.MeshStandardMaterial({
            color: portalColors[i],
            emissive: portalColors[i],
            emissiveIntensity: 0.45
          })
        )
        torus.position.set(Math.cos(angle) * 16, 2, Math.sin(angle) * 16)
        torus.lookAt(0, 2, 0)
        this.decorGroup.add(torus)
        this.animatedRings.push(torus)
      }
    } else if (sid === 'toeic_city') {
      // Illuminated 3D TOEIC Business City
      const roadGrid = new THREE.GridHelper(110, 22, 0x94a3b8, 0xe2e8f0)
      this.decorGroup.add(roadGrid)

      for (const dist of TOEIC_CITY_DISTRICTS) {
        const [bx, , bz] = dist.position
        const [w, h, d] = dist.size
        const building = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(dist.color),
            transparent: true,
            opacity: 0.32,
            roughness: 0.25,
            metalness: 0.45
          })
        )
        building.position.set(bx, h / 2, bz)
        this.decorGroup.add(building)

        const wire = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
          new THREE.LineBasicMaterial({ color: dist.color, transparent: true, opacity: 0.85 })
        )
        wire.position.set(bx, h / 2, bz)
        this.decorGroup.add(wire)

        const lbl = this.createLandmarkLabel(`${dist.icon} ${dist.nameZh}`, bx, h + 2.5, bz, 'wu-landmark-city')
        lbl.element.style.pointerEvents = 'auto'
        lbl.element.style.cursor = 'pointer'
        lbl.element.onclick = () => {
          this.focusPosition(bx, h * 0.55, bz, 34)
          this.callbacks.onSelectDistrict?.(dist.id, dist.topics)
        }
        this.decorGroup.add(lbl)
      }
    } else if (sid === 'monster_arena') {
      // Colosseum ring + 3D procedural Forgetting Monster Boss
      const arenaRing = new THREE.Mesh(
        new THREE.RingGeometry(13, 22, 48),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, transparent: true, opacity: 0.18 })
      )
      arenaRing.rotation.x = Math.PI / 2
      this.decorGroup.add(arenaRing)

      const monster = new THREE.Group()
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(5.2, 1),
        new THREE.MeshStandardMaterial({
          color: 0xe11d48,
          emissive: 0x881337,
          roughness: 0.3,
          metalness: 0.35
        })
      )
      monster.add(core)

      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a })
      const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 10), eyeMat)
      leftEye.position.set(-1.9, 1.3, 4.4)
      const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 10), eyeMat)
      rightEye.position.set(1.9, 1.3, 4.4)
      monster.add(leftEye, rightEye)

      for (let i = 0; i < 6; i++) {
        const shard = new THREE.Mesh(
          new THREE.ConeGeometry(1.1, 3.4, 5),
          new THREE.MeshStandardMaterial({ color: 0x9f1239, emissive: 0x4c0519 })
        )
        const a = (i / 6) * Math.PI * 2
        shard.position.set(Math.cos(a) * 7.2, Math.sin(a * 2) * 2.2, Math.sin(a) * 7.2)
        shard.rotation.z = a
        monster.add(shard)
      }

      monster.position.set(0, 6.5, 0)
      const hpRatio = data.monsterHpRatio ?? 1
      monster.scale.setScalar(0.55 + Math.max(0.25, hpRatio) * 0.7)
      this.monsterGroup = monster
      this.decorGroup.add(monster)
      this.decorGroup.add(this.createLandmarkLabel('👾 遗忘怪兽 BOSS', 0, 14.5, 0, 'wu-landmark-boss'))
    }
  }

  public resetCameraForScene(sceneId: SceneId) {
    this.flyTargetPos = null
    this.flyLookAt = null
    const presets: Record<SceneId, [[number, number, number], [number, number, number]]> = {
      word_universe: [[0, 46, 118], [0, 0, 0]],
      synonym_galaxy: [[0, 48, 86], [0, 0, 0]],
      antonym_world: [[0, 22, 82], [0, 0, 0]],
      root_forest: [[0, 34, 68], [0, 6, 0]],
      affix_factory: [[0, 28, 66], [0, 6, 0]],
      etymology_museum: [[0, 24, 64], [0, 4, 0]],
      spelling_maze: [[0, 42, 68], [0, 0, 0]],
      sound_lab: [[0, 44, 72], [0, 0, 0]],
      word_evolution: [[0, 28, 64], [0, 0, 0]],
      polysemy_portal: [[0, 22, 46], [0, 2, 0]],
      toeic_city: [[48, 44, 58], [0, 6, 0]],
      monster_arena: [[0, 18, 42], [0, 6, 0]]
    }
    const [pos, target] = presets[sceneId] || presets.word_universe
    this.camera.position.set(...pos)
    this.controls.target.set(...target)
    this.controls.update()
  }

  private updateVisibleLabels(force = false) {
    const now = performance.now()
    if (!force && now - this.lastLabelUpdateTs < (this.lowPerformanceMode ? 240 : 120)) return
    this.lastLabelUpdateTs = now

    // In focused V2/V3 group mode, ALWAYS show crisp clickable labels for every word in the group (<=15)
    if (this.isFocusedGroupMode) {
      for (let i = 0; i < this.labelPool.length; i++) {
        const slot = this.labelPool[i]
        if (i < this.nodeList.length) {
          const n = this.nodeList[i]
          const isSel = n.id === this.selectedWordId
          slot.obj.visible = true
          slot.el.style.display = 'block'
          slot.el.style.pointerEvents = 'auto'
          slot.el.style.cursor = 'pointer'
          slot.el.textContent = this.focusedWordCaptions.get(n.id) || n.id
          slot.el.className = isSel ? 'wu-3d-label wu-3d-label-selected' : 'wu-3d-label'
          slot.el.onclick = (ev) => {
            ev.stopPropagation()
            this.callbacks.onSelectWord(n.id)
          }
          slot.obj.position.set(n.x, n.y + n.size + 1.15, n.z)
        } else {
          slot.obj.visible = false
          slot.el.style.display = 'none'
          slot.el.style.pointerEvents = 'none'
          slot.el.onclick = null
        }
      }
      return
    }

    const maxVisible = this.lowPerformanceMode ? 12 : 30
    this.camera.updateMatrixWorld()
    this.projScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix)

    const chosen: Array<{ node: NodePosition3D; priority: number; kind: 'selected' | 'neighbor' | 'near' }> = []
    const chosenIds = new Set<string>()

    const addNode = (id: string, priority: number, kind: 'selected' | 'neighbor' | 'near') => {
      if (chosenIds.has(id)) return
      const idx = this.nodeIndexMap.get(id)
      if (idx === undefined) return
      const node = this.nodeList[idx]
      this.tmpVec.set(node.x, node.y, node.z)
      if (kind !== 'selected' && !this.frustum.containsPoint(this.tmpVec)) return
      chosenIds.add(id)
      chosen.push({ node, priority, kind })
    }

    if (this.selectedWordId) {
      addNode(this.selectedWordId, 10000, 'selected')
    }
    if (this.expandedSubgraph) {
      for (const nid of this.expandedSubgraph.nodeIds) {
        const d = this.expandedSubgraph.nodeDepths[nid] ?? 2
        if (d <= 1) addNode(nid, 5000 - d * 100, 'neighbor')
        if (chosen.length >= maxVisible) break
      }
    }

    // Fill remaining slots with closest/highest-degree nodes inside camera frustum
    if (chosen.length < maxVisible && this.nodeList.length > 0) {
      const camPos = this.camera.position
      const candidates: Array<{ node: NodePosition3D; score: number }> = []
      const stride = this.nodeList.length > 2500 ? Math.ceil(this.nodeList.length / 1800) : 1
      for (let i = 0; i < this.nodeList.length; i += stride) {
        const n = this.nodeList[i]
        if (chosenIds.has(n.id)) continue
        this.tmpVec.set(n.x, n.y, n.z)
        if (!this.frustum.containsPoint(this.tmpVec)) continue
        const dist = camPos.distanceTo(this.tmpVec)
        if (dist > 145) continue
        const score = 200 - dist + Math.min(20, n.degree * 2)
        candidates.push({ node: n, score })
      }
      candidates.sort((a, b) => b.score - a.score)
      for (const c of candidates) {
        if (chosen.length >= maxVisible) break
        chosen.push({ node: c.node, priority: c.score, kind: 'near' })
        chosenIds.add(c.node.id)
      }
    }

    for (let i = 0; i < this.labelPool.length; i++) {
      const slot = this.labelPool[i]
      if (i < chosen.length) {
        const item = chosen[i]
        slot.obj.visible = true
        slot.el.style.display = 'block'
        slot.el.style.pointerEvents = 'auto'
        slot.el.style.cursor = 'pointer'
        slot.el.textContent = item.node.id
        slot.el.className =
          item.kind === 'selected'
            ? 'wu-3d-label wu-3d-label-selected'
            : item.kind === 'neighbor'
              ? 'wu-3d-label wu-3d-label-neighbor'
              : 'wu-3d-label'
        slot.el.onclick = (ev) => {
          ev.stopPropagation()
          this.callbacks.onSelectWord(item.node.id)
        }
        slot.obj.position.set(item.node.x, item.node.y + item.node.size + 1.1, item.node.z)
      } else {
        slot.obj.visible = false
        slot.el.style.display = 'none'
        slot.el.style.pointerEvents = 'none'
        slot.el.onclick = null
      }
    }
  }

  private handlePointerDown = (ev: PointerEvent) => {
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY }
  }

  private handlePointerMove = (ev: PointerEvent) => {
    const now = performance.now()
    if (now - this.lastRaycastTs < (this.lowPerformanceMode ? 90 : 40)) return
    this.lastRaycastTs = now
    if (!this.instancedMesh || this.instancedMesh.count === 0) return

    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1

    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObject(this.instancedMesh, false)
    if (hits.length > 0 && hits[0].instanceId !== undefined) {
      const idx = hits[0].instanceId
      if (idx !== this.hoveredIndex && idx < this.nodeList.length) {
        this.hoveredIndex = idx
        this.renderer.domElement.style.cursor = 'pointer'
        this.callbacks.onHoverWord?.(this.nodeList[idx].id)
      }
    } else if (this.hoveredIndex !== -1) {
      this.hoveredIndex = -1
      this.renderer.domElement.style.cursor = 'grab'
      this.callbacks.onHoverWord?.(null)
    }
  }

  private handlePointerUp = (ev: PointerEvent) => {
    const dx = ev.clientX - this.pointerDownPos.x
    const dy = ev.clientY - this.pointerDownPos.y
    if (dx * dx + dy * dy > 36) return // dragged orbit, not click
    if (!this.instancedMesh || this.instancedMesh.count === 0) return

    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1

    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObject(this.instancedMesh, false)
    if (hits.length > 0 && hits[0].instanceId !== undefined) {
      const node = this.nodeList[hits[0].instanceId]
      if (node) {
        this.callbacks.onSelectWord(node.id)
      }
    }
  }

  private handleResize() {
    if (this.disposed) return
    const width = Math.max(this.container.clientWidth, 320)
    const height = Math.max(this.container.clientHeight, 240)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
    this.labelRenderer.setSize(width, height)
  }

  private animate = () => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.animate)

    const t = performance.now() * 0.001

    // Smooth camera fly-to
    if (this.flyTargetPos && this.flyLookAt) {
      this.camera.position.lerp(this.flyTargetPos, 0.08)
      this.controls.target.lerp(this.flyLookAt, 0.1)
      if (this.camera.position.distanceTo(this.flyTargetPos) < 0.6) {
        this.flyTargetPos = null
        this.flyLookAt = null
      }
    }

    this.controls.update()

    // Gentle animations: in focused V2 group mode, camera & nodes stay strictly steady (no drift!)
    if (!this.lowPerformanceMode) {
      if (this.selectionHalo.visible) {
        this.selectionHalo.lookAt(this.camera.position)
        this.selectionHalo.rotation.z = t * 1.1
      }
      if (this.antonymPulseOrb) {
        // Gentle opposing left-right motion expressing antonym polarity
        this.antonymPulseOrb.position.x = Math.sin(t * 2.1) * 6.5
        this.antonymPulseOrb.rotation.y = t * 1.5
      }
      if (!this.isFocusedGroupMode) {
        if (this.starfield) this.starfield.rotation.y += 0.00025
        if (this.currentSceneId === 'sound_lab') {
          this.animatedRings.forEach((ring, i) => {
            const s = 1 + Math.sin(t * 2.2 - i * 0.65) * 0.035
            ring.scale.set(s, s, 1)
          })
        }
        if (this.currentSceneId === 'polysemy_portal') {
          this.animatedRings.forEach((portal, i) => {
            portal.rotation.z = t * (0.4 + i * 0.08)
          })
        }
      }
    }

    if (this.monsterGroup) {
      this.monsterGroup.rotation.y = t * 0.65
      this.monsterGroup.position.y = 6.5 + Math.sin(t * 2.4) * 0.75
      if (this.monsterShakeFrames > 0) {
        this.monsterShakeFrames--
        this.monsterGroup.position.x = (Math.random() - 0.5) * 1.8
      } else {
        this.monsterGroup.position.x = 0
      }
    }

    this.updateVisibleLabels(false)

    this.renderer.render(this.scene, this.camera)
    this.labelRenderer.render(this.scene, this.camera)

    // FPS telemetry
    this.frameCount++
    const now = performance.now()
    if (now - this.fpsWindowStart >= 750) {
      const fps = Math.round((this.frameCount * 1000) / (now - this.fpsWindowStart))
      this.callbacks.onFpsUpdate?.(fps)
      this.frameCount = 0
      this.fpsWindowStart = now
    }
  }

  public dispose() {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.resizeObserver.disconnect()
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown)
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp)
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove)
    this.controls.dispose()
    this.disposeGroupChildren(this.decorGroup)
    this.labelPool.forEach((s) => s.el.remove())
    if (this.instancedMesh) {
      this.instancedMesh.geometry.dispose()
      ;(this.instancedMesh.material as THREE.Material).dispose()
    }
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.labelRenderer.domElement.remove()
  }
}
