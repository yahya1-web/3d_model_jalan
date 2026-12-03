
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js";

document.addEventListener("DOMContentLoaded", () => {
    // =====================================================
    // 1. PENGATURAN DASAR
    // =====================================================

    const viewer = document.querySelector("#three-viewer");
    const statusLabel = document.querySelector(".status-label, #viewer-status");

    if (!viewer) {
        console.error('Elemen "#three-viewer" tidak ditemukan di HTML.');
        return;
    }

    const FILES = {
        centerline: "centerline_jalan.geojson",
        road: "garis jalan1.geojson",
        edge: "garis tepi jalan1.geojson",
        drain: "garis siring1.geojson",
        points: "titik pengukuran1.geojson"
    };

    const COLORS = {
        centerline: 0xffdf70,
        road: 0x36c5f0,
        edge: 0xff9f43,
        drain: 0x399cff,
        TP: 0xffa940,
        JL: 0x35c9e8,
        AS: 0xf15b70,
        SR: 0x438cff,
        BS: 0xb68cff,
        "TP-": 0xf4d35e,
        TB: 0xffffff,
        OTHER: 0xb8c2cc
    };

    function setStatus(message, color = "#d6a84b") {
        if (!statusLabel) return;

        statusLabel.textContent = message;
        statusLabel.style.color = color;
    }

    // =====================================================
    // 2. INISIALISASI THREE.JS
    // =====================================================

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101923);

    const camera = new THREE.PerspectiveCamera(
        45,
        viewer.clientWidth / viewer.clientHeight,
        0.1,
        100000
    );

    camera.position.set(0, 180, 260);

    const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(viewer.clientWidth, viewer.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    viewer.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.screenSpacePanning = true;
    controls.minDistance = 5;
    controls.maxDistance = 3000;

    scene.add(new THREE.AmbientLight(0xffffff, 1.2));

    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(100, 200, 150);
    scene.add(sun);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const raycaster = new THREE.Raycaster();
    raycaster.params.Points.threshold = 1.5;

    const pointer = new THREE.Vector2();

    let pointObjects = [];
    let modelCenter = { x: 0, y: 0, z: 0 };
    let modelRadius = 100;

    // =====================================================
    // 3. MEMBACA GEOJSON
    // =====================================================

    async function loadGeoJSON(filename) {
        const url = `./${encodeURIComponent(filename)}`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(
                `Gagal membaca ${filename} (HTTP ${response.status})`
            );
        }

        return response.json();
    }

    function getFeatures(data) {
        if (data.type === "FeatureCollection") {
            return data.features || [];
        }

        if (data.type === "Feature") {
            return [data];
        }

        return [];
    }

    function collectCoordinates(geometry, result = []) {
        if (!geometry) return result;

        const type = geometry.type;
        const coordinates = geometry.coordinates;

        if (type === "Point") {
            result.push(coordinates);
        } else if (
            type === "LineString" ||
            type === "MultiPoint"
        ) {
            result.push(...coordinates);
        } else if (
            type === "MultiLineString" ||
            type === "Polygon"
        ) {
            coordinates.forEach(part => result.push(...part));
        } else if (type === "MultiPolygon") {
            coordinates.forEach(polygon => {
                polygon.forEach(ring => result.push(...ring));
            });
        }

        return result;
    }

    function getModelCenter(allCoordinates) {
        const xs = allCoordinates.map(c => Number(c[0]));
        const ys = allCoordinates.map(c => Number(c[1]));
        const zs = allCoordinates.map(c => Number(c[2] ?? 0));

        return {
            x: (Math.min(...xs) + Math.max(...xs)) / 2,
            y: (Math.min(...ys) + Math.max(...ys)) / 2,
            z: (Math.min(...zs) + Math.max(...zs)) / 2
        };
    }

    // Konversi koordinat sumber [X, Y, Z] ke sumbu Three.js.
    // X tetap X, Z menjadi tinggi, dan Y dibalik ke sumbu kedalaman.
    function toThreePosition(coord) {
        return new THREE.Vector3(
            Number(coord[0]) - modelCenter.x,
            Number(coord[2] ?? 0) - modelCenter.z,
            -(Number(coord[1]) - modelCenter.y)
        );
    }

    // =====================================================
    // 4. MEMBUAT GARIS 3D
    // =====================================================

    function addLineLayer(data, color, layerName) {
        const features = getFeatures(data);
        const layerGroup = new THREE.Group();
        layerGroup.name = layerName;

        let vertexCount = 0;

        features.forEach(feature => {
            const geometry = feature.geometry;
            if (!geometry) return;

            const segments = [];

            if (geometry.type === "LineString") {
                segments.push(geometry.coordinates);
            } else if (geometry.type === "MultiLineString") {
                segments.push(...geometry.coordinates);
            } else {
                return;
            }

            // Setiap fitur/segmen dibuat terpisah.
            // Tidak menyambungkan garis yang berbeda.
            segments.forEach(segment => {
                if (!segment || segment.length < 2) return;

                const positions = [];

                segment.forEach(coord => {
                    const p = toThreePosition(coord);
                    positions.push(p.x, p.y, p.z);
                    vertexCount++;
                });

                const lineGeometry = new THREE.BufferGeometry();
                lineGeometry.setAttribute(
                    "position",
                    new THREE.Float32BufferAttribute(positions, 3)
                );

                const material = new THREE.LineBasicMaterial({
                    color,
                    linewidth: 2
                });

                const line = new THREE.Line(lineGeometry, material);
                line.userData = feature.properties || {};

                layerGroup.add(line);
            });
        });

        modelGroup.add(layerGroup);

        return {
            group: layerGroup,
            featureCount: features.length,
            vertexCount
        };
    }

    // =====================================================
    // 5. MEMBUAT TITIK PENGUKURAN 3D
    // =====================================================

    function addPointLayer(data) {
        const features = getFeatures(data);
        const groups = {};

        features.forEach(feature => {
            if (!feature.geometry || feature.geometry.type !== "Point") {
                return;
            }

            const properties = feature.properties || {};
            const code = String(properties.D || "OTHER").trim();
            const coordinates = feature.geometry.coordinates;

            if (!groups[code]) {
                groups[code] = [];
            }

            groups[code].push({
                coordinate: coordinates,
                properties
            });
        });

        const pointGroup = new THREE.Group();
        pointGroup.name = "Titik Pengukuran";

        Object.entries(groups).forEach(([code, records]) => {
            const positions = [];

            records.forEach(record => {
                const p = toThreePosition(record.coordinate);
                positions.push(p.x, p.y, p.z);
            });

            const geometry = new THREE.BufferGeometry();

            geometry.setAttribute(
                "position",
                new THREE.Float32BufferAttribute(positions, 3)
            );

            const material = new THREE.PointsMaterial({
                color: COLORS[code] ?? COLORS.OTHER,
                size: 3.2,
                sizeAttenuation: true
            });

            const points = new THREE.Points(geometry, material);

            // Menyimpan atribut untuk identifikasi titik.
            points.userData.records = records;
            points.userData.category = code;

            pointGroup.add(points);
            pointObjects.push(points);
        });

        modelGroup.add(pointGroup);

        return {
            group: pointGroup,
            featureCount: features.length,
            categoryCount: Object.keys(groups).length
        };
    }

    // =====================================================
    // 6. MEMUAT SELURUH LAYER
    // =====================================================

    async function loadAllLayers() {
        setStatus("Memuat data survei 3D...");

        const results = {};

        const layerDefinitions = [
            ["centerline", COLORS.centerline, "Centerline Jalan"],
            ["road", COLORS.road, "Garis Jalan"],
            ["edge", COLORS.edge, "Garis Tepi Jalan"],
            ["drain", COLORS.drain, "Garis Siring"]
        ];

        try {
            // Baca semua file GeoJSON.
            const loaded = {};

            for (const [key, filename] of Object.entries(FILES)) {
                loaded[key] = await loadGeoJSON(filename);
            }

            // Tentukan pusat model dari semua koordinat.
            const allCoordinates = [];

            Object.values(loaded).forEach(data => {
                getFeatures(data).forEach(feature => {
                    collectCoordinates(feature.geometry, allCoordinates);
                });
            });

            if (!allCoordinates.length) {
                throw new Error("Tidak ditemukan koordinat pada GeoJSON.");
            }

            modelCenter = getModelCenter(allCoordinates);

            const xs = allCoordinates.map(c => Number(c[0]));
            const ys = allCoordinates.map(c => Number(c[1]));
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);

            modelRadius = Math.max(maxX - minX, maxY - minY) / 2;

            // Buat layer garis.
            for (const [key, color, label] of layerDefinitions) {
                results[key] = addLineLayer(
                    loaded[key],
                    color,
                    label
                );
            }

            // Buat layer titik.
            results.points = addPointLayer(loaded.points);

            // Atur kamera setelah seluruh data dimuat.
            resetCamera();

            // Tampilkan jumlah fitur bila elemen tersedia.
            updateStatistics(results);

            setStatus("Visualisasi 3D siap", "#42d392");

            console.log("Data survei berhasil dimuat:", results);

        } catch (error) {
            console.error(error);
            setStatus("Gagal memuat data. Periksa nama file GeoJSON.", "#ff7373");
        }
    }

    // =====================================================
    // 7. KAMERA DAN NAVIGASI
    // =====================================================

    function resetCamera() {
       const distance = Math.max(modelRadius * 1.15, 30);

        camera.position.set(
            distance * 0.8,
            distance * 0.85,
            distance * 1.1
        );

        camera.near = 0.1;
        camera.far = Math.max(distance * 100, 10000);
        camera.updateProjectionMatrix();

        controls.target.set(0, 0, 0);
        controls.update();
    }

    function setCameraView(view) {
        const d = Math.max(modelRadius * 2.2, 80);

        if (view === "top") {
            camera.position.set(0, d * 1.5, 0.01);
        } else if (view === "front") {
            camera.position.set(0, d * 0.25, d * 1.5);
        } else if (view === "side") {
            camera.position.set(d * 1.5, d * 0.25, 0);
        }

        controls.target.set(0, 0, 0);
        controls.update();
    }

    document.querySelector("#view-top")?.addEventListener("click", () => {
        setCameraView("top");
    });

    document.querySelector("#view-front")?.addEventListener("click", () => {
        setCameraView("front");
    });

    document.querySelector("#view-side")?.addEventListener("click", () => {
        setCameraView("side");
    });

    document.querySelector("#view-reset")?.addEventListener("click", () => {
        resetCamera();
    });

    document.querySelector("#view-fullscreen")?.addEventListener("click", async () => {
        try {
            if (!document.fullscreenElement) {
                await viewer.requestFullscreen();
            } else {
                await document.exitFullscreen();
            }
        } catch (error) {
            console.warn("Fullscreen tidak tersedia:", error);
        }
    });

    // =====================================================
    // 8. IDENTIFIKASI TITIK SAAT DIKLIK
    // =====================================================

    const infoBox = document.querySelector("#point-info, #feature-info");

    renderer.domElement.addEventListener("click", event => {
        const rect = renderer.domElement.getBoundingClientRect();

        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointer, camera);

        const hits = raycaster.intersectObjects(pointObjects);

        if (!hits.length) return;

        const hit = hits[0];
        const records = hit.object.userData.records;
        const record = records?.[hit.index];

        if (!record || !infoBox) return;

        const p = record.properties;

        infoBox.innerHTML = `
            <strong>Informasi Titik Pengukuran</strong>
            <div>Nomor Titik: ${p.P ?? "-"}</div>
            <div>Kode: ${p.D ?? "-"}</div>
            <div>Northing: ${p.N ?? "-"}</div>
            <div>Easting: ${p.E ?? "-"}</div>
            <div>Elevasi Z: ${p.Z ?? "-"}</div>
        `;
    });

    // =====================================================
    // 9. STATISTIK DASHBOARD
    // =====================================================

    function updateStatistics(results) {
        const values = {
            centerline: results.centerline?.featureCount ?? 0,
            road: results.road?.featureCount ?? 0,
            edge: results.edge?.featureCount ?? 0,
            drain: results.drain?.featureCount ?? 0,
            points: results.points?.featureCount ?? 0
        };

        const selectors = {
            centerline: "#count-centerline",
            road: "#count-road",
            edge: "#count-edge",
            drain: "#count-drain",
            points: "#count-points"
        };

        Object.entries(selectors).forEach(([key, selector]) => {
            const element = document.querySelector(selector);
            if (element) element.textContent = values[key];
        });
    }

    // =====================================================
    // 10. KONTROL VISIBILITAS LAYER
    // =====================================================

    document.querySelectorAll("[data-layer]").forEach(input => {
        input.addEventListener("change", () => {
            const layer = modelGroup.getObjectByName(input.dataset.layer);

            if (layer) {
                layer.visible = input.checked;
            }
        });
    });

    // =====================================================
    // 11. MENU DASHBOARD DAN PETA
    // =====================================================

    const menuLinks = document.querySelectorAll(".side-menu a");

    menuLinks.forEach(link => {
        link.addEventListener("click", () => {
            menuLinks.forEach(item => item.classList.remove("active"));
            link.classList.add("active");
        });
    });

    const mapImage = document.querySelector(".map-preview img");

    if (mapImage) {
        mapImage.addEventListener("load", () => {
            console.log("Peta wilayah berhasil dimuat.");
        });

        mapImage.addEventListener("error", () => {
            console.warn("Gambar peta wilayah belum ditemukan.");
        });
    }

    const sections = document.querySelectorAll(
        "#overview, #visualisasi, #peta, #informasi"
    );

    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;

                const sectionId = entry.target.id;

                menuLinks.forEach(link => {
                    link.classList.toggle(
                        "active",
                        link.getAttribute("href") === `#${sectionId}`
                    );
                });
            });
        }, {
            rootMargin: "-20% 0px -65% 0px"
        });

        sections.forEach(section => observer.observe(section));
    }

    const yearElement = document.querySelector(
        ".dashboard-footer .current-year"
    );

    if (yearElement) {
        yearElement.textContent = new Date().getFullYear();
    }

    // =====================================================
    // 12. RESPONSIVE DAN ANIMASI
    // =====================================================

    function resizeViewer() {
        const width = viewer.clientWidth;
        const height = viewer.clientHeight;

        if (!width || !height) return;

        camera.aspect = width / height;
        camera.updateProjectionMatrix();

        renderer.setSize(width, height);
    }

    if ("ResizeObserver" in window) {
        new ResizeObserver(resizeViewer).observe(viewer);
    } else {
        window.addEventListener("resize", resizeViewer);
    }

    function animate() {
        requestAnimationFrame(animate);

        controls.update();
        renderer.render(scene, camera);
    }

    animate();

    // Mulai membaca data.
    loadAllLayers();
});
