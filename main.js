// ==========================================
// 1. 初始化视窗（简约派学术浅色底图）
// ==========================================
const map = L.map('map', { zoomControl: false }).setView([30.673, 104.143], 13);
L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxZoom: 20 }).addTo(map);
L.control.zoom({ position: 'bottomright' }).addTo(map);

// ==========================================
// 2. 简约扁平化色彩与数据源配置
// ==========================================
const poiLayers = {
    school: { url: 'data/XX.json', color: '#8b5cf6', icon: '🎓', data: null, layer: L.layerGroup() }, // 柔和紫
    hospital: { url: 'data/YL.json', color: '#ef4444', icon: '🏥', data: null, layer: L.layerGroup() }, // 稳重红
    market: { url: 'data/SQ.json', color: '#f59e0b', icon: '🛍️', data: null, layer: L.layerGroup() }, // 温暖黄
    park: { url: 'data/GY.json', color: '#10b981', icon: '🌲', data: null, layer: L.layerGroup() }   // 自然绿
};

// 🚀 核心优化：将成华区行政边界切换为高质感实线蓝色
const geoLayers = {
    boundary: { 
        url: 'data/CHQ.json', 
        layer: L.layerGroup(), 
        type: '行政边界', 
        data: null, 
        style: { color: '#2563eb', weight: 2.5, fillColor: '#2563eb', fillOpacity: 0.01 } // 🚀 已去掉 dashArray 变为实线，色彩更新为标准学术蓝
    },
    road: { 
        url: 'data/lrdl.json', 
        layer: L.layerGroup(), 
        type: '城市公路', 
        data: null, 
        style: { color: '#4b5563', weight: 2, opacity: 0.85 } // 深石板灰
    },
    railway: { 
        url: 'data/lrrl.json', 
        layer: L.layerGroup(), 
        type: '铁路网', 
        data: null, 
        style: { color: '#111827', weight: 2, dashArray: '6, 5' } // 高对比度铁路线
    }
};

let bufferCircle = null; 

function getFeatureName(properties, defaultName = "未知要素") {
    if (!properties) return defaultName;
    const exactKeys = ['name', 'NAME', '名称', 'Name', 'title', 'TYM'];
    for (let key of exactKeys) {
        if (properties[key] && String(properties[key]).trim() !== '') {
            return String(properties[key]).trim();
        }
    }
    for (let key in properties) {
        if (key.includes('名') || key.toLowerCase().includes('name')) {
            if (properties[key] && String(properties[key]).trim() !== '') {
                return String(properties[key]).trim();
            }
        }
    }
    for (let key in properties) {
        if (key !== 'OBJECTID' && key !== 'id' && properties[key] && typeof properties[key] !== 'object') {
            return String(properties[key]).trim();
        }
    }
    return defaultName;
}

// ==========================================
// 3. 图层上图引擎
// ==========================================
async function loadAllGisFeatures() {
    // A. 加载线面网络
    for (let key in geoLayers) {
        try {
            const res = await fetch(geoLayers[key].url);
            const geojson = await res.json();
            geoLayers[key].data = geojson; 
            
            L.geoJSON(geojson, {
                style: geoLayers[key].style,
                onEachFeature: (feature, layer) => {
                    const name = getFeatureName(feature.properties, geoLayers[key].type);
                    layer.bindPopup(`<strong>${name}</strong>`);
                    
                    layer.on('click', (e) => {
                        L.DomEvent.stopPropagation(e); 
                        updateActiveElementAndAttributes(feature.properties, name, geoLayers[key].type);
                        executeBufferAnalysis(e.latlng);
                    });
                }
            }).addTo(geoLayers[key].layer);
            geoLayers[key].layer.addTo(map);
        } catch (e) { console.warn(`线面层 [${key}] 未就绪。`); }
    }

    // B. 加载公共配套点
    for (let key in poiLayers) {
        try {
            const response = await fetch(poiLayers[key].url);
            const geojson = await response.json();
            poiLayers[key].data = geojson; 

            L.geoJSON(geojson, {
                pointToLayer: (feature, latlng) => {
                    return L.marker(latlng, {
                        icon: L.divIcon({
                            className: 'custom-tech-icon',
                            html: `<div class="marker-badge" style="--m-color: ${poiLayers[key].color}"><span>${poiLayers[key].icon}</span></div>`,
                            iconSize: [20, 20], iconAnchor: [10, 10]
                        })
                    });
                },
                onEachFeature: (feature, layer) => {
                    const name = getFeatureName(feature.properties, translateKey(key));
                    layer.bindPopup(`<strong>${poiLayers[key].icon} ${name}</strong>`);
                    
                    layer.on('click', (e) => {
                        L.DomEvent.stopPropagation(e); 
                        updateActiveElementAndAttributes(feature.properties, name, translateKey(key));
                        executeBufferAnalysis(e.latlng);
                    });
                }
            }).addTo(poiLayers[key].layer);
            poiLayers[key].layer.addTo(map);
        } catch (error) { console.error(`设施层 [${key}] 加载障碍。`, error); }
    }
}

loadAllGisFeatures();

// ==========================================
// 4. 全属性字段模糊检索
// ==========================================
const searchInput = document.getElementById('search-input');
const searchResults = document.getElementById('search-results');

searchInput.addEventListener('input', function() {
    const keyword = this.value.trim().toLowerCase();
    searchResults.innerHTML = ''; 

    if (!keyword) return;

    let matchCount = 0;
    let htmlContent = '';

    for (let key in poiLayers) {
        const geojson = poiLayers[key].data;
        if (!geojson || !geojson.features) continue;

        geojson.features.forEach(feature => {
            const props = feature.properties;
            const name = getFeatureName(props, translateKey(key));
            let isMatch = false;
            let matchedFieldInfo = ''; 

            for (let attrKey in props) {
                const attrVal = String(props[attrKey]).toLowerCase();
                if (attrVal.includes(keyword)) {
                    isMatch = true;
                    if (!attrKey.includes('名') && !attrKey.toLowerCase().includes('name')) {
                        matchedFieldInfo = `属性 [${attrKey}]: "${props[attrKey]}"`;
                    }
                    break; 
                }
            }

            if (isMatch) {
                matchCount++;
                const coords = feature.geometry.coordinates;
                htmlContent += `
                    <div class="result-item" onclick="flyToAnyFeature(${coords[1]}, ${coords[0]}, '${name}', '${poiLayers[key].icon}', ${JSON.stringify(props).replace(/"/g, '&quot;')}, '${translateKey(key)}')">
                        <span><strong>${poiLayers[key].icon} ${name}</strong></span>
                        <span class="matched-field-hint">${matchedFieldInfo || '✨ 匹配核心字段'}</span>
                    </div>
                `;
            }
        });
    }

    for (let key in geoLayers) {
        const geojson = geoLayers[key].data;
        if (!geojson || !geojson.features) continue;

        geojson.features.forEach(feature => {
            const props = feature.properties;
            const name = getFeatureName(props, geoLayers[key].type);
            let isMatch = false;
            let matchedFieldInfo = '';

            for (let attrKey in props) {
                const attrVal = String(props[attrKey]).toLowerCase();
                if (attrVal.includes(keyword)) {
                    isMatch = true;
                    if (!attrKey.includes('名') && !attrKey.toLowerCase().includes('name')) {
                        matchedFieldInfo = `属性 [${attrKey}]: "${props[attrKey]}"`;
                    }
                    break;
                }
            }

            if (isMatch) {
                matchCount++;
                const centerCoords = calculateFeatureCenter(feature);
                htmlContent += `
                    <div class="result-item" onclick="flyToAnyFeature(${centerCoords[0]}, ${centerCoords[1]}, '${name}', '🔷', ${JSON.stringify(props).replace(/"/g, '&quot;')}, '${geoLayers[key].type}')">
                        <span><strong>🔷 ${name}</strong></span>
                        <span class="matched-field-hint">${matchedFieldInfo || '✨ 匹配地理空间网'}</span>
                    </div>
                `;
            }
        });
    }

    searchResults.innerHTML = matchCount === 0 ? '<p class="hint" style="color:#ef4444; padding:6px 4px;">无检索匹配结果</p>' : htmlContent;
});

function calculateFeatureCenter(feature) {
    const type = feature.geometry.type;
    const geom = feature.geometry.coordinates;
    if (type === 'Point') return [geom[1], geom[0]];
    if (type === 'LineString' || type === 'MultiPoint') return [geom[0][1], geom[0][0]];
    if (type === 'Polygon' || type === 'MultiLineString') return [geom[0][0][1], geom[0][0][0]];
    if (type === 'MultiPolygon') return [geom[0][0][0][1], geom[0][0][0][0]];
    return [30.673, 104.143];
}

window.flyToAnyFeature = function(lat, lng, name, icon, properties, categoryName) {
    const targetLoc = L.latLng(lat, lng);
    map.flyTo(targetLoc, 16, { animate: true, duration: 0.8 });
    setTimeout(() => {
        L.popup().setLatLng(targetLoc).setContent(`<strong>${icon} ${name}</strong>`).openOn(map);
        updateActiveElementAndAttributes(properties, name, categoryName);
        executeBufferAnalysis(targetLoc); 
    }, 800);
};

// ==========================================
// 5. 联动面板渲染与学术级缓冲区算子
// ==========================================
function updateActiveElementAndAttributes(properties, name, categoryName) {
    document.getElementById('active-name-box').innerHTML = `[${categoryName}] ${name}`;
    const panel = document.getElementById('attribute-panel');
    if (!properties || Object.keys(properties).length === 0) {
        panel.innerHTML = `<p class="hint">该要素无其余属性字段。</p>`;
        return;
    }
    let tableHtml = `<table class="tech-attr-table"><thead><tr><th>属性字段</th><th>属性值</th></tr></thead><tbody>`;
    for (let key in properties) {
        let val = properties[key];
        if (val === null || val === undefined || val === '') val = '-';
        tableHtml += `<tr><td><strong>${key}</strong></td><td>${val}</td></tr>`;
    }
    tableHtml += `</tbody></table>`;
    panel.innerHTML = tableHtml;
}

function executeBufferAnalysis(centerLatLng) {
    if (bufferCircle) map.removeLayer(bufferCircle);
    
    // 800米极简虚线生活圈
    bufferCircle = L.circle(centerLatLng, {
        radius: 800, color: '#2563eb', weight: 1.5, fillColor: '#2563eb', fillOpacity: 0.04, dashArray: '4, 4'
    }).addTo(map);

    let reportHtml = `<h3>空间步行圈分析</h3>
                      <p style="color:#2563eb; font-size:11px; font-weight:600; margin-bottom:6px;">📍 已生成 800 米（15分钟）服务圈半径</p>
                      <ul style="list-style:none; padding:0; margin:0; font-size:11px; color:#374151;">`;
                      
    for (let key in poiLayers) {
        let insideCount = 0;
        const geojson = poiLayers[key].data;
        if (geojson && geojson.features) {
            geojson.features.forEach(feature => {
                const coords = feature.geometry.coordinates;
                const distance = map.distance(centerLatLng, L.latLng(coords[1], coords[0]));
                if (distance <= 800) insideCount++;
            });
        }
        reportHtml += `<li style="padding: 4px 0; display:flex; justify-content:space-between; border-bottom:1px solid #f3f4f6;">
                        <span>${poiLayers[key].icon} ${translateKey(key)}</span>
                        <span>服务覆盖 <strong style="color:#2563eb;">${insideCount}</strong> 处</span>
                       </li>`;
    }
    reportHtml += `</ul>`;
    document.getElementById('analysis-result').innerHTML = reportHtml;
}

map.on('click', function(e) {
    document.getElementById('active-name-box').innerHTML = `自定义空间选点`;
    document.getElementById('attribute-panel').innerHTML = `<p class="hint">当前聚焦自由空间选点：<br>Lat: ${e.latlng.lat.toFixed(5)}<br>Lng: ${e.latlng.lng.toFixed(5)}</p>`;
    executeBufferAnalysis(e.latlng);
});

document.getElementById('layer-school').addEventListener('change', (e) => switchPoiLayer('school', e.target.checked));
document.getElementById('layer-hospital').addEventListener('change', (e) => switchPoiLayer('hospital', e.target.checked));
document.getElementById('layer-market').addEventListener('change', (e) => switchPoiLayer('market', e.target.checked));
document.getElementById('layer-park').addEventListener('change', (e) => switchPoiLayer('park', e.target.checked));
document.getElementById('layer-boundary').addEventListener('change', (e) => switchGeoLayer('boundary', e.target.checked));
document.getElementById('layer-road').addEventListener('change', (e) => switchGeoLayer('road', e.target.checked));
document.getElementById('layer-railway').addEventListener('change', (e) => switchGeoLayer('railway', e.target.checked));
function switchPoiLayer(key, isShow) { isShow ? poiLayers[key].layer.addTo(map) : map.removeLayer(poiLayers[key].layer); }
function switchGeoLayer(key, isShow) { isShow ? geoLayers[key].layer.addTo(map) : map.removeLayer(geoLayers[key].layer); }
function translateKey(key) { const dict = { school: '教育资源', hospital: '医疗机构', market: '便民商超', park: '生态公园' }; return dict[key] || key; }