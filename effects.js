// ОБЩИЕ ВИЗУАЛЬНЫЕ ЭФФЕКТЫ
// Вынесено из game.js. Матричный шум на канвасе: используется интро, кат-сценой выхода и финальным экраном.
// Классический скрипт: функции общие для всей игры (глобальная область, как в data.js / scenes.js).

        // ==================== ШУМ ЗАГРУЗКИ ИНТЕРФЕЙСА (переиспользуемый) ====================
        // Фон из цифр и заглавных латинских букв. Параметризован цветом и разгоном
        // скорости мерцания — используется и на интро, и на финальном экране.
        function startMatrixNoise(canvas, options = {}) {
            const {
                chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
                bgColor = '#05030b',
                dimColor = (a) => `rgba(130, 130, 165, ${a})`,
                brightColor = 'rgba(225, 225, 240, 0.85)',
                brightChance = 0.035,
                marginChance = 0.34,
                baseInterval = 90,
                rampMultiplier = 1,
                rampMs = 0,
                transparentBg = false,
                spreadMs = 0,
                sprayMs = 0,
                sprayBgColor = null,
                calmFps = 0,              // если > 0 — плавное спокойное мерцание в 40 FPS
                calmFlickerChance = 0.06  // какая доля символов слегка меняется каждый кадр
            } = options;


            const ctx = canvas.getContext('2d');
            let running = true;
            let raf = null;
            let lastDraw = 0;
            const startT = performance.now();
            // Пороги появления клеток для режима "распылитель": у каждой клетки
            // свой случайный момент, поэтому экран заполняется точечно, а не кругом.
            let sprayThresh = null;
            let sprayCols = 0;

            function resize() {
                const dpr = window.devicePixelRatio || 1;
                canvas.width = canvas.clientWidth * dpr;
                canvas.height = canvas.clientHeight * dpr;
            }
            resize();
            window.addEventListener('resize', resize);

            function draw() {
                const dpr = window.devicePixelRatio || 1;
                const fontSize = 14 * dpr;
                const cellW = fontSize * 0.62;
                const cellH = fontSize * 1.15;

                if (transparentBg) {
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                } else {
                    ctx.fillStyle = bgColor;
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                }
                ctx.font = `${fontSize}px 'Arial', monospace`;
                ctx.textBaseline = 'top';

                const cols = Math.ceil(canvas.width / cellW);
                const rows = Math.ceil(canvas.height / cellH);

                // Радиус распространения от центра (для spreadMs > 0): 0 -> весь экран
                const cc = cols / 2, cr = rows / 2;
                const maxDist = Math.sqrt(cc * cc + cr * cr);
                let radius = maxDist;
                if (spreadMs > 0) {
                    let p = (performance.now() - startT) / spreadMs;
                    if (p > 1) p = 1;
                    const eased = 1 - Math.pow(1 - p, 2); // ускоряющееся распространение
                    radius = maxDist * eased;
                }

                // Прогресс распыления (0..1): доля экрана, которая уже "прогрузилась"
                let sprayP = 1;
                if (sprayMs > 0) {
                    sprayP = (performance.now() - startT) / sprayMs;
                    if (sprayP > 1) sprayP = 1;
                    // раскладываем/пересоздаём пороги при изменении размера сетки
                    if (!sprayThresh || sprayCols !== cols || sprayThresh.length !== cols * rows) {
                        sprayCols = cols;
                        sprayThresh = new Float32Array(cols * rows);
                        for (let i = 0; i < sprayThresh.length; i++) sprayThresh[i] = Math.random();
                    }
                }

                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        if (spreadMs > 0) {
                            const dc = c - cc, dr = r - cr;
                            if (Math.sqrt(dc * dc + dr * dr) > radius) continue;
                        }
                        // === РЕЖИМ РАСПЫЛИТЕЛЯ (аэрограф) ===
                        // Клетка "прогружается", когда прогресс времени дошёл до её
                        // случайного порога, и ПОСЛЕ этого остаётся занятой навсегда:
                        // никаких marginChance-пропусков, чтобы экран не мерцал дырами,
                        // а точечно и необратимо заполнялся сеткой символов.
                        if (sprayMs > 0 && sprayThresh) {
                            if (sprayThresh[r * cols + c] > sprayP) continue; // ещё не прогрузилась
                            // тёмная плашка под клеткой — закрывает чат под канвасом,
                            // так что распылитель реально ЗАМЕНЯЕТ экран, а не лежит поверх
                            if (sprayBgColor) {
                                ctx.fillStyle = sprayBgColor;
                                ctx.fillRect(c * cellW, r * cellH, cellW + 1, cellH + 1);
                            }
                            const ch = chars[(Math.random() * chars.length) | 0];
                            const bright = Math.random() < brightChance;
                            ctx.fillStyle = bright ? brightColor : dimColor(0.35 + Math.random() * 0.55);
                            ctx.fillText(ch, c * cellW, r * cellH);
                            continue;
                        }

                        if (Math.random() < marginChance) continue; // пропуски, как на скриншоте-референсе
                        const ch = chars[(Math.random() * chars.length) | 0];
                        const bright = Math.random() < brightChance;
                        ctx.fillStyle = bright ? brightColor : dimColor(0.10 + Math.random() * 0.22);
                        ctx.fillText(ch, c * cellW, r * cellH);
                    }
                }
            }

            // === СПОКОЙНЫЙ РЕЖИМ (calmFps > 0) ===
            // Сетка символов хранится между кадрами, каждый кадр меняется лишь малая доля клеток —
            // остальное неподвижно, поэтому мерцание спокойное, а перерисовка дешёвая.
            let calmGrid = null, calmCols = 0, calmRows = 0, calmDpr = 1;

            function calmCellStyle() {
                const bright = Math.random() < brightChance;
                return {
                    ch: chars[(Math.random() * chars.length) | 0],
                    color: bright ? brightColor : dimColor(0.10 + Math.random() * 0.18)
                };
            }

            function drawCalm() {
                const dpr = window.devicePixelRatio || 1;
                const fontSize = 14 * dpr;
                const cellW = fontSize * 0.62;
                const cellH = fontSize * 1.15;
                const cols = Math.ceil(canvas.width / cellW);
                const rows = Math.ceil(canvas.height / cellH);

                ctx.font = `${fontSize}px 'Arial', monospace`;
                ctx.textBaseline = 'top';

                // первый кадр или смена размера: фон + полная сетка
                if (!calmGrid || calmCols !== cols || calmRows !== rows || calmDpr !== dpr) {
                    calmCols = cols; calmRows = rows; calmDpr = dpr;
                    calmGrid = new Array(cols * rows);
                    ctx.fillStyle = bgColor;
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    for (let r = 0; r < rows; r++) {
                        for (let c = 0; c < cols; c++) {
                            // немного воздуха, чтобы фон не был сплошной кашей
                            if (Math.random() < 0.22) { calmGrid[r * cols + c] = null; continue; }
                            const cell = calmCellStyle();
                            calmGrid[r * cols + c] = cell;
                            ctx.fillStyle = cell.color;
                            ctx.fillText(cell.ch, c * cellW, r * cellH);
                        }
                    }
                    return;
                }

                // дальше — меняем только малую долю клеток
                const n = calmGrid.length;
                const changes = Math.max(1, Math.round(n * calmFlickerChance));
                for (let k = 0; k < changes; k++) {
                    const i = (Math.random() * n) | 0;
                    const c = i % cols, r = (i / cols) | 0;
                    ctx.fillStyle = bgColor;
                    ctx.fillRect(c * cellW, r * cellH, cellW + 1, cellH + 1);
                    if (Math.random() < 0.15) { calmGrid[i] = null; continue; }   // клетка «дышит»: гаснет...
                    const cell = calmCellStyle();                                  // ...или меняет символ
                    calmGrid[i] = cell;
                    ctx.fillStyle = cell.color;
                    ctx.fillText(cell.ch, c * cellW, r * cellH);
                }
            }

            function currentInterval(now) {
                if (!rampMs || rampMultiplier <= 1) return baseInterval;
                let p = (now - startT) / rampMs;
                if (p > 1) p = 1;
                const mult = 1 + (rampMultiplier - 1) * p; // 1x -> rampMultiplier x
                return baseInterval / mult;
            }

            function loop(now) {
                if (!running) return;

                if (calmFps > 0) {
                    // Спокойный режим: около 40 FPS
                    if (now - lastDraw >= 1000 / calmFps) {
                        lastDraw = now;
                        if (!document.hidden) drawCalm();
                    }
                } else {
                    // Обычный режим: редкая перерисовка — мерцание, а не анимация 60fps
                    if (now - lastDraw > currentInterval(now)) {
                        lastDraw = now;
                        if (!document.hidden) draw();   // скрытую вкладку не рисуем: экономим CPU, время идёт дальше
                    }
                }
                nextFrame(loop);   // цикл продолжается в ОБОИХ режимах, в том числе на фоне
            }
            nextFrame(loop);

            return function stop() {
                running = false;
                window.removeEventListener('resize', resize);
            };
        }
