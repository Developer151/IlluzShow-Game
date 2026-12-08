// ИНТРО-ЗАСТАВКА
// Вынесено из game.js. Заставка «ЗАПУСК ИЛЛЮЗGAME»; запускается из window.onload в game.js. Использует startMatrixNoise (effects.js).
// Классический скрипт: функции общие для всей игры (глобальная область, как в data.js / scenes.js).

        // Промаргивание: несколько раз чередуем "видимое" и "скрытое" состояние
        // со случайным интервалом, как будто элемент не хочет прогрузиться,
        // и только потом оставляем его на экране насовсем.
        async function flickerToggle(showFn, hideFn, cycles, minDelay, maxDelay) {
            for (let i = 0; i < cycles; i++) {
                showFn();
                await sleep(minDelay + Math.random() * (maxDelay - minDelay));
                hideFn();
                await sleep((minDelay * 0.6) + Math.random() * (maxDelay - minDelay) * 0.6);
            }
            showFn();
        }

        // ==================== ASCII-ЗАСТАВКА ====================
        async function playIntroSplash() {
            const splash = document.getElementById('intro-splash');
            const frame = splash.querySelector('.splash-frame');
            const kicker = splash.querySelector('.splash-kicker');
            const matrixCanvas = document.getElementById('intro-matrix-canvas');
            const art = document.getElementById('splash-ascii');
            const bits = document.getElementById('splash-bits');
            const continueHint = document.getElementById('splash-continue');

            const asciiLogo = [
                " _   __   _____   _____   _   _  _    ____",
                " | | /  | |  _  | |  _  | | | / || \\  |    |",
                " | |/   | | | | | | | | | | |/  ||  \\ |_/\\ /",
                " | | /| | | | | | | | | | |     ||  |  _ < \\",
                " | |/ | | | | | | | | | | | |\\  ||  / / \\/ |",
                " |_/  |_|/__| |_|/__| |_| |_| \\_||_/  |____/",
                " _____      ___       _    _   ____",
                " | ____|    /   \\     | \\__/ | |  __|",
                "| |       /     \\    |      | | |__",
                " | |  _   /  /_\\  \\   | |\\/| | |  __|",
                " | |_| | /  _____  \\  | |  | | | |___",
                "  |_____//__/     \\__\\ |_|  |_| |_____|"
            ].join("\n");

            const binary = "01001001010100100100";

            // Массив строк не меняем — просто делим его на две смысловые части:
            // первые 6 строк это "ИЛЛЮЗ", последние 6 — "ГЕЙМ".
            const illuzLines = asciiLogo.split("\n").slice(0, 6);
            const gameLines = asciiLogo.split("\n").slice(6, 12);
            const illuzPart = illuzLines.join("\n");
            const gamePart = gameLines.join("\n");

            // "Пустые" версии — те же строки, но из пробелов той же длины.
            // Место под них уже зарезервировано, поэтому верстка не дёргается,
            // хотя текста на экране как бы нет.
            const blankLines = (lines) => lines.map(l => " ".repeat(l.length)).join("\n");
            const illuzBlank = blankLines(illuzLines);
            const gameBlank = blankLines(gameLines);

            // --- Начальное состояние: виден только шум, всё остальное скрыто ---
            const stopMatrix = startMatrixNoise(matrixCanvas);
            frame.style.opacity = '0';       // рамочка целиком (фон + border + outline + тень)
            kicker.style.opacity = '0';
            art.textContent = illuzBlank + "\n" + gameBlank; // высота уже зарезервирована
            bits.textContent = '';

            // --- Фаза 1: чистый шум загрузки интерфейса ---
            await sleep(1300);

            // --- Фаза 2: промаргивает рамочка целиком — фон, обе рамки (border+outline)
            // и свечение появляются вместе одним морганием, а не по отдельности ---
            await flickerToggle(
                () => { frame.style.opacity = '1'; },
                () => { frame.style.opacity = '0'; },
                6, 45, 150
            );
            await sleep(120);

            // --- Фаза 3: промаргивает заголовок "ЗАПУСК ИЛЛЮЗGAME" ---
            await flickerToggle(
                () => { kicker.style.opacity = '1'; },
                () => { kicker.style.opacity = '0'; },
                6, 45, 150
            );

            // --- Фаза 4: промаргивает ИЛЛЮЗ, затем ГЕЙМ (как и раньше) ---
            await flickerToggle(
                () => { art.textContent = illuzPart + "\n" + gameBlank; },
                () => { art.textContent = illuzBlank + "\n" + gameBlank; },
                6, 45, 150
            );
            await sleep(180);
            await flickerToggle(
                () => { art.textContent = illuzPart + "\n" + gamePart; },
                () => { art.textContent = illuzPart + "\n" + gameBlank; },
                6, 45, 150
            );

            // ВТОРАЯ ПОЛОВИНА ПРОГРУЖЕНА — теперь плавно гасим матричный шум
            matrixCanvas.style.transition = 'opacity 1000ms ease';
            matrixCanvas.style.opacity = '0';
            stopMatrix(); // Останавливаем рендер в фоне

            // Бинарная строка появляется после того, как обе части прогрузились.
            bits.textContent = binary;

            // --- Ждём действия игрока: клавиша, клик или тап — и сразу входим в игру,
            // чтобы не резать анимацию по таймеру и не заставлять ждать зря. ---
            continueHint.classList.add('visible');
            await new Promise(resolve => {
                function proceed() {
                    window.removeEventListener('keydown', proceed);
                    window.removeEventListener('mousedown', proceed);
                    window.removeEventListener('touchstart', proceed);
                    resolve();
                }
                window.addEventListener('keydown', proceed, { once: true });
                window.addEventListener('mousedown', proceed, { once: true });
                window.addEventListener('touchstart', proceed, { once: true });
            });

            splash.classList.add('fade-out');
            matrixCanvas.style.transition = 'opacity 450ms ease';
            matrixCanvas.style.opacity = '0';
        
            await new Promise(resolve => setTimeout(resolve, 450));
            splash.remove();
            stopMatrix(); // Останавливаем рендер, чтобы не жрал ресурсы в фоне
        }
