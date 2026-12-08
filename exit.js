// ВИЗУАЛ КАТ-СЦЕНЫ ВЫХОДА
// Вынесено из game.js. Сам сценарий выхода (exitIllusionCutscene) остаётся в scenes.js и вызывает renderAsciiCircle, startMatrixRain и startMatrixNoise (effects.js).
// Классический скрипт: функции общие для всей игры (глобальная область, как в data.js / scenes.js).

        // --- Не используется (нет вызовов в проекте): pixelTransition, hex2rgb, lerpColor, fadeToBlack ---
        // Оставлено как есть после выноса из game.js; можно удалить, если не нужно.
        function pixelTransition(fromColor, toColor, duration) {
            return new Promise(resolve => {
                const ov = document.getElementById('pixel-overlay');
                ov.style.opacity = '1';
                const start = performance.now();
                function step(now) {
                    let p = (now - start) / duration;
                    if (p > 1) p = 1;
                    const c = lerpColor(fromColor, toColor, p);
                    // квантование "пикселей": ступенчатая смена (эффект пикселизации по времени)
                    ov.style.background = c;
                    document.body.style.background = c;
                    if (p < 1) nextFrame(step);
                    else resolve();
                }
                nextFrame(step);
            });
        }

        function hex2rgb(h) {
            h = h.replace('#', '');
            return [parseInt(h.substr(0,2),16), parseInt(h.substr(2,2),16), parseInt(h.substr(4,2),16)];
        }
        function lerpColor(a, b, t) {
            // квантуем t по 12 ступеням -> ступенчатая "пиксельная" смена
            const steps = 12;
            const qt = Math.round(t * steps) / steps;
            const ca = hex2rgb(a), cb = hex2rgb(b);
            const r = Math.round(ca[0] + (cb[0]-ca[0])*qt);
            const g = Math.round(ca[1] + (cb[1]-ca[1])*qt);
            const bl = Math.round(ca[2] + (cb[2]-ca[2])*qt);
            return `rgb(${r},${g},${bl})`;
        }

        // Плавное затемнение в чёрный через pixel-overlay (поверх цифр, под текстом)
        function fadeToBlack(duration) {
            return new Promise(resolve => {
                const ov = document.getElementById('pixel-overlay');
                ov.style.background = '#000000';
                ov.style.opacity = '0';
                const start = performance.now();
                function step(now) {
                    let p = (now - start) / duration;
                    if (p > 1) p = 1;
                    ov.style.opacity = String(p);
                    if (p < 1) nextFrame(step);
                    else resolve();
                }
                nextFrame(step);
            });
        }

        // ASCII-круг: наполнитель — серые 1/0, круг — половина красная / половина ярко-фиолетовая
        async function renderAsciiCircle() {
        const containerWidth = (output && output.clientWidth) || window.innerWidth;
        const R = 22;
        const cols = R * 2 + 1;
    
        // Реальное соотношение: ширина символа ≈ 0.6 * fontSize,
        // высота строки = lineHeight * fontSize = 1 * fontSize.
        // Значит клетка выше, чем шире, примерно в 1.6–1.7 раза.
        // Компенсируем это коэффициентом сжатия по Y.
        const cellAspect = 0.62;        // ширина / высота символа
        const ySquash = 2.0 / cellAspect; // ≈ 1.61 — во столько раз сжимаем Y
    
        let fontSize = containerWidth / (cols * (cellAspect + 0.06));
        fontSize = Math.max(8, Math.min(fontSize, 60));
        const letterSpacing = Math.max(0, Math.round(fontSize * 0.06));
    
        // Какие строки вообще содержат кольцо
        const ringRowsY = [];
        for (let y = -R; y <= R; y++) {
            let hasRing = false;
            for (let x = -R; x <= R; x++) {
                const dist = Math.sqrt(x * x + (y * ySquash) * (y * ySquash));
                if (Math.abs(dist - R) < 0.9) { hasRing = true; break; }
            }
            if (hasRing) ringRowsY.push(y);
        }
    
        const wrap = document.createElement('div');
        wrap.style.fontFamily = "'Arial', monospace";
        wrap.style.lineHeight = '1';
        wrap.style.fontSize = fontSize + 'px';
        wrap.style.letterSpacing = letterSpacing + 'px';
        wrap.style.whiteSpace = 'pre';
        wrap.style.textAlign = 'center';
        wrap.style.overflow = 'hidden';   // ← не даём кругу вылезти за контейнер
        output.appendChild(wrap);
    
        const ringSpans = [];
        let charCount = 0;
    
        for (const y of ringRowsY) {
            const rowDiv = document.createElement('div');
            for (let x = -R; x <= R; x++) {
                const dist = Math.sqrt(x * x + (y * ySquash) * (y * ySquash));
                if (Math.abs(dist - R) < 0.9) {
                    const span = document.createElement('span');
                    span.textContent = Math.random() < 0.5 ? '1' : '0';
                    span.style.color = 'rgba(255, 90, 40, .55)';
                    rowDiv.appendChild(span);
                    ringSpans.push(span);
                    charCount++;
                    if (charCount % 5 === 0) {
                        output.scrollTop = output.scrollHeight;
                        await sleep(28 + Math.random() * 22);
                    }
                } else {
                    rowDiv.appendChild(document.createTextNode(' '));
                }
            }
            wrap.appendChild(rowDiv);
            output.scrollTop = output.scrollHeight;
            await sleep(70 + Math.random() * 80);
        }
    
        // Мерцание кольца
        await new Promise(resolve => {
            const start = performance.now();
            const durationMs = 1000;
            let lastDraw = 0;
            let raf2 = null;   // ← объявляем ДО первого requestAnimationFrame
    
            function tick(now) {
                if (now - lastDraw > 110) {
                    lastDraw = now;
                    ringSpans.forEach(span => {
                        // иногда пробел — «дыхание»
                        const roll = Math.random();
                        if (roll < 0.08) {
                            span.textContent = ' ';
                        } else {
                            span.textContent = Math.random() < 0.5 ? '1' : '0';
                        }
                        const bright = Math.random() < 0.14;
                        span.style.color = bright
                            ? 'rgba(255, 150, 60, .95)'
                            : `rgba(255, 70, 30, ${(0.35 + Math.random() * 0.4).toFixed(2)})`;
                    });
                }
                if (now - start < durationMs) {
                    nextFrame(tick);
                } else {
                    ringSpans.forEach(span => {
                        span.textContent = Math.random() < 0.5 ? '1' : '0';
                        span.style.color = 'rgba(255, 90, 40, .85)';
                    });
                    resolve();
                }
            }
            nextFrame(tick);
        });
    
        output.scrollTop = output.scrollHeight;
        }

        function startMatrixRain() {
            return new Promise(resolve => {
                const canvas = document.getElementById('matrix-canvas');
                canvas.style.display = 'block';
        
                // ← сохраняем ссылку на stop первого запуска
                let stopNoise = startMatrixNoise(canvas, {
                    rampMultiplier: 5,
                    rampMs: 10000
                });
        
                const errorEl = document.getElementById('final-error');
                (async () => {
                    await sleep(10000);
                    errorEl.classList.add('breathing');
        
                    stopNoise();   // ← теперь работает — ссылка есть
                    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        
                    stopNoise = startMatrixNoise(canvas, {
                        calmFps: 40,
                        calmFlickerChance: 0.05,
                        brightChance: 0.012,
                        bgColor: '#05030b',
                        dimColor: (a) => `rgba(125, 125, 155, ${a})`,
                        brightColor: 'rgba(220, 220, 240, 0.75)'
                    });
                })();
        
                resolve();
            })
        }
