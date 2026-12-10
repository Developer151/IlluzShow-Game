// Основная логика, интерфейс, состояние и игровой цикл.

        // ==================== ДАННЫЕ ИГРЫ ====================
        function getAgeStageIndex(age) {
            const index = AGE_STAGES.findIndex(stage => age >= stage.min && age < stage.max);
            return index === -1 ? AGE_STAGES.length - 1 : index;
        }
        
        function getAgeStage(age) {
            return AGE_STAGES[getAgeStageIndex(age)];
        }

        // Тип склонения по последним цифрам числа (КЭ):
        // 1 -> "год" (21, 31...), 2-4 -> "года" (22-24...), остальное, включая 0, 10, 11-20, 25+ -> "лет"
        function ageForm(n) {
            const two = n % 100;
            const last = n % 10;
            if (two >= 11 && two <= 20) return 3;
            if (last === 1) return 1;
            if (last >= 2 && last <= 4) return 2;
            return 3;
        }

        const AGE_LIMIT = 76.5;

        function formatAge(age) {
            if (age === undefined || age === null || age < 0) return '—';

            // Обычный возраст: "1 год", "3 года", "5 лет", "21 год", "22 года", "25 лет"
            if (age < AGE_LIMIT) {
                const n = Math.floor(age);
                return `${n} ${['', 'год', 'года', 'лет'][ageForm(n)]}`;
            }

            // После 76,5: основной счётчик замирает на 76, дальше идёт "+N избыточный/ых год/года/лет".
            // Склонение считается от самого избытка N, а не от общего возраста.
            const excess = Math.floor(age) - 76;
            const form = ageForm(excess);
            const adj = form === 1 ? 'избыточный' : 'избыточных';
            const noun = ['', 'год', 'года', 'лет'][form];
            return `76+${excess} ${adj} ${noun}`;
        }

                /*
                    Плавный переход:
                    последние 25% каждого этапа начинают подмешивать события следующего.
                    Пример:
                    возраст 8.75–10 — постепенно появляются события диапазона 10–15;
                    возраст 14–15 — события подросткового периода начинают появляться раньше.
                */
        function getEventForAge(age) {
            const stageIndex = getAgeStageIndex(age);
            const currentStage = AGE_STAGES[stageIndex];
            const nextStage = AGE_STAGES[stageIndex + 1];
        
            let allowedStageIds = [currentStage.id];
        
            if (nextStage) {
                const stageLength = currentStage.max - currentStage.min;
                const transitionStart = currentStage.max - stageLength * 0.25;
        
                if (age >= transitionStart) {
                    const transitionProgress =
                        (age - transitionStart) / (currentStage.max - transitionStart);
        
                    // Вероятность события следующего этапа растёт от 0% до 70%.
                    if (Math.random() < transitionProgress * 0.7) {
                        allowedStageIds = [nextStage.id];
                    }
                }
            }
        
            const availableEvents = EVENTS_POOL.filter(event =>
                event.stages.some(stageId => allowedStageIds.includes(stageId))
            );
        
            return availableEvents[Math.floor(Math.random() * availableEvents.length)];
        }
        
        function getAgeStep(age) {
            const stage = getAgeStage(age);
            return stage.step;
        }
        
        function calculateDeathChance(actions) {
            const baseChance = 1; // Начальный шанс 5%
            const growthRate = 1.5; // Каждый шаг умножает шанс на 1.5
            const chance = baseChance * Math.pow(growthRate, actions);
            return Math.min(100, chance); // Максимум 100%
        }

        // Проверка на случайную смерть после 76.5 лет
        async function checkPostLimitDeath() {
            if (gameState.age >= 76.5) {
                gameState.postLimitActions++;
                const chance = calculateDeathChance(gameState.postLimitActions);
                const roll = Math.random() * 100; // Бросаем кубик от 0 до 100

                // Выводим предупреждение игроку
                print(`⚠️ Твоё тело изношено. Риск смерти: ${chance.toFixed(1)}%`, 'color-red');

                if (roll < chance) {
                    // Смерть наступила
                    header(' СМЕРТЬ ОТ ИЗНОСА ТЕЛА ');
                    print('Твой организм исчерпал свои ресурсы. Иллюзорность больше не может удерживать эту оболочку.', 'color-gray');
                    print('Последние ощущения растворяются в тишине.', 'color-violet');
                    print('');

                    gameState.alive = false;
                    gameState.death_count += 1;
                    gameState.in_purgatory = true;

                    announceAchievements();

                    await sleep(2000);
                    await purgatory();
                    return true; // Игрок умер
                } else {
                    print('Ты выжил... пока что.', 'color-gray');
                    print('');
                }
            }
            return false; // Игрок жив
        }

        async function ageLimitDeath() {
            gameState.age = 76.5;
            gameState.alive = false;
            gameState.death_count += 1;
            gameState.in_purgatory = true;
        
            header(' ЗАВЕРШЕНИЕ ЖИЗНИ ');
            print('Твоё тело дошло до предела этой иллюзорности.', 'color-gray');
            print('Последние ощущения растворяются в тишине.', 'color-violet');
            print('');
        
            announceAchievements();
        
            await sleep(1800);
            return purgatory();
        }

        // ==================== ЛУЧШИЕ МОМЕНТЫ ПАРТИИ ====================
        // «Ценность» выбора в explore: мораль и разум в плюс, нарушения в минус
        function momentScore(effects) {
            const e = effects || {};
            return (e.morality || 0) * 2 + (e.intellect || 0) + (e.emotions || 0)
                 + (e.awareness || 0) - (e.violations || 0) * 3;
        }

        function recordPartyMoment(age, event, choice) {
            if (!Array.isArray(gameState.partyMoments)) gameState.partyMoments = [];
            gameState.partyMoments.push({
                age: age,
                name: event.name,
                choice: choice.text,
                score: momentScore(choice.effects)
            });
        }

        // Реплика ИИ КЗ + 3 лучших события партии (по порядку их наступления)
        async function showBestMoments() {
            await aiSay('В последней партии у вас были следующие лучшие моменты:');
            const all = Array.isArray(gameState.partyMoments) ? gameState.partyMoments : [];
            const best = all
                .map((m, i) => ({ ...m, i }))
                .sort((a, b) => (b.score - a.score) || (a.i - b.i))
                .slice(0, 3)
                .sort((a, b) => a.i - b.i);
            if (!best.length) {
                print('— пока нет —', 'color-gray');
            } else {
                best.forEach(m => {
                    print(`◆ ${formatAge(m.age)} — ${m.name}: ${m.choice}`, 'color-cyan');
                });
            }
            print('');
        }

        // ==================== ПАНЕЛЬ КОМАНД ЧИСТИЛИЩА ====================
        // Верстка как в пульте: ряд кнопок над строкой ввода. Пока две команды: stats и achieve.
        function showPurgatoryCmdBar() {
            if (document.getElementById('purgatory-cmd-bar')) return;
            const bar = document.createElement('div');
            bar.id = 'purgatory-cmd-bar';
            ['stats', 'achieve'].forEach(cmd => {
                const b = document.createElement('button');
                b.type = 'button';
                b.textContent = cmd;
                b.onclick = () => { if (typeof injectExitInput === 'function') injectExitInput(cmd); };
                bar.appendChild(b);
            });
            inputArea.parentNode.insertBefore(bar, inputArea);
            output.scrollTop = output.scrollHeight;
        }

        function hidePurgatoryCmdBar() {
            const bar = document.getElementById('purgatory-cmd-bar');
            if (bar) bar.remove();
        }

        // ==================== СОСТОЯНИЕ ИГРЫ ====================
        // Чистое начальное состояние (новая игра / новая регистрация)
        function freshGameState() {
            return {
                consciousness_id: "",
                is_engineer: false,
                avatar_name: "",
                country: "",
                city: "",
                location: "",
                settlement_type: "",
                party_number: 0,
                party_count: 0,
                is_first_party: false,
                scenario: ["", "", ""],
                darkness: 50,
                light: 50,
                party_direction: "neutral",
                stats: { intellect: 10, morality: 10, emotions: 10, awareness: 0, violations: 0 },
                start_stats: {},
                inventory: [],
                visited_countries: new Set(),
                visited_cities: new Set(),
                visited_locations: new Set(),
                rebirth_count: 0,
                death_count: 0,
                age: 0,
                alive: true,
                in_purgatory: false,
                kz_verdict: "",
                history: [],
                partyMoments: [],   // события explore за текущую партию (для «лучших моментов»)
                color_scheme: "",
                achievements: JSON.parse(JSON.stringify(DEFAULT_ACHIEVEMENTS)),
                postLimitActions: 0,
                fatigue: { n: 0, cmd: 0, choice: 0 },
                fatigueHints: { a: false, b: false },
                tutorial_active: false,
                workUnlockedNotificationShown: false, 
                workHighlightActive: false,
                workHighlightUses: 0,
                exited_illusion: false   // сохранение сделано перед кат-сценой выхода: применить его нельзя
            };
        }

        let gameState = freshGameState();

        let currentScene = "intro";
        let isBusy = false;
        let typingTimeout = null;

        // ==================== УТИЛИТЫ ====================
        const output = document.getElementById('game-output');
        const inputArea = document.getElementById('input-area');
        const commandInput = document.getElementById('command-input');
        const inputHint = document.getElementById('input-hint');
        let aiSayColor = 'color-lime';   // цвет реплик ИИ (меняется на светло-синий в кат-сцене выхода)
        let injectExitInput = null;     // позволяет кнопкам панели Чистилища подать команду как набранную
        let activeExitInputAbort = null; // функция прерывания текущего ввода режима запроса (для форса по таймеру)
        const spriteLayer = document.getElementById('sprite-layer');
        const spriteContent = document.getElementById('sprite-content');

        function getSaveKey() {
            // Если пульт передал флаг, используем ключ для тестов, иначе — для прода
            return window.__dbg_save_key || 'IlluzGameSave';
        }

        function cls() {
            output.innerHTML = '';
        }

        function print(text, className = '') {
            const div = document.createElement('div');
            div.className = className;
            div.textContent = text;
            output.appendChild(div);
            output.scrollTop = output.scrollHeight;
            return div;
        }

        function printHTML(html) {
            const div = document.createElement('div');
            div.innerHTML = html.trim()
            output.appendChild(div);
            output.scrollTop = output.scrollHeight;
        }

        async function printSlow(text, delay = 25, className = '', targetElement = null) {
            return new Promise(resolve => {
                let div;
                if (targetElement) {
                    div = targetElement;
                    div.textContent = ''; // Очищаем окно диалога
                } else {
                    div = document.createElement('div');
                    div.className = className;
                    output.appendChild(div);
                }

                const start = performance.now();
                let shown = 0;
                
                function type() {
                    const target = Math.min(text.length, Math.floor((performance.now() - start) / delay) + 1);
                    if (target > shown) {
                        shown = target;
                        div.textContent = text.slice(0, shown);
                        if (!targetElement) output.scrollTop = output.scrollHeight; // Скроллим только основной чат
                    }
                    if (shown < text.length) {
                        typingTimeout = bgTimeout(type, delay);
                    } else {
                        typingTimeout = null;
                        resolve();
                    }
                }
                type();
            });
        }

        function stopTyping() {
            if (typingTimeout) {
                bgClear(typingTimeout);
                typingTimeout = null;
            }
        }

        function header(title) {
            printHTML(`<div class="stage-header"> ${title.trim().toUpperCase()}</div>`);
        }

        String.prototype.centerPad = function(totalWidth) {
            const str = this.toString();
            const padding = totalWidth - str.length;
            const left = Math.floor(padding / 2);
            const right = padding - left;
            return ' '.repeat(Math.max(0, left)) + str + ' '.repeat(Math.max(0, right));
        };

        function divider() {
            printHTML('<div class="divider-line"></div>');        
        }
        function aiSay(text, delay = 20, targetElement = null) {
            if (targetElement) {
                // Печатаем ТОЛЬКО текст, так как имя уже есть в HTML
                return printSlow(text, delay, aiSayColor, targetElement);
            }
            // Старое поведение для основного чата
            return printSlow(`◈ ИИ Корабля Земля: ${text}`, delay, aiSayColor);
        }
        function tutorialAiSay(text, delay = 20) {
            printHTML(`<div class="ai-name">◈ ИИ Корабля Земля:</div>`);
            return printSlow(text, delay, aiSayColor);
        }

        function showSprite(type) {
            spriteContent.style.background = getSpriteBackground(type);
            spriteLayer.classList.add('visible');
        }

        function hideSprite() {
            spriteLayer.classList.remove('visible');
        }

        function getSpriteBackground(type) {
            switch(type) {
                case 'purgatory':
                    return 'radial-gradient(ellipse at center, rgba(128, 0, 128, 0.4) 0%, transparent 70%)';
                case 'scan':
                    return 'radial-gradient(ellipse at center, rgba(0, 255, 0, 0.3) 0%, transparent 70%)';
                case 'street':
                    return 'linear-gradient(180deg, rgba(100, 100, 150, 0.3) 0%, transparent 100%)';
                case 'tunnel':
                    return 'radial-gradient(circle at center, rgba(255, 255, 255, 0.5) 0%, rgba(100, 100, 100, 0.2) 50%, transparent 100%)';
                default:
                    return 'transparent';
            }
        }

        function getRandomLocation(country) {
            if (!LOCATIONS[country]) {
                console.warn(`Страна "${country}" не найдена в LOCATIONS!`);
                return { city: "Неизвестно", address: "Неизвестно" };
            }
            const cities = Object.keys(LOCATIONS[country]);
            const city = cities[Math.floor(Math.random() * cities.length)];
            const addresses = LOCATIONS[country][city];
            const address = addresses[Math.floor(Math.random() * addresses.length)];
            return { city, address };
        }

        function buildFamilyString(baseProfession) {
            const others = PROFESSIONS.filter(p => p !== baseProfession);
            const second = others[Math.floor(Math.random() * others.length)];
            return `семье ${baseProfession} и ${second}`;
        }

        function familyDisplay(family) {
            if (family.startsWith("семье ")) {
                return "Семья " + family.slice(6);
            }
            return family.charAt(0).toUpperCase() + family.slice(1);
        }

        function directionDisplay(direction) {
            const mapping = { "ascend": "Возвышение", "descend": "Падение", "neutral": "Нейтральный" };
            return mapping[direction] || direction;
        }

        function printDarknessLightSummary() {
            const d = gameState.darkness;
            const l = gameState.light;
        
            const darkCol = gameState.color_scheme === 'black_white' ? '#000000' : '#cc5de8';
            const lightCol = gameState.color_scheme === 'black_white' ? '#ffffff' : '#51cf66';
            const grayCol = '#868e96';
        
            const [darkTop, darkBottom] = forceBar5(d, darkCol, grayCol);
            const [lightTop, lightBottom] = forceBar5(l, lightCol, grayCol);
        
            // Верстка через классы
            const html = `
                <div class="dl-summary">
                    <div class="dl-row">
                        <div class="dl-label">Мрак:</div>
                        <div class="dl-bars">
                            <div>${darkTop}</div>
                            <div>${darkBottom}</div>
                        </div>
                        <div class="dl-value">${d}%</div>
                    </div>
                    <div class="dl-row">
                        <div class="dl-label">Свет:</div>
                        <div class="dl-bars">
                            <div>${lightTop}</div>
                            <div>${lightBottom}</div>
                        </div>
                        <div class="dl-value">${l}%</div>
                    </div>
                </div>
            `;
            
            printHTML(html);
        }

        function forceBar5(value, filledColor, emptyColor) {
            const tens = Math.floor(value / 10);
            const rem = value % 10;
            let top, bottom;

            if (rem === 0) {
                top = tens;
                bottom = tens;
            } else if (rem <= 5) {
                top = tens + 1;
                bottom = tens;
            } else {
                top = tens + 1;
                bottom = tens + 1;
            }

            top = Math.min(10, Math.max(0, top));
            bottom = Math.min(10, Math.max(0, bottom));

            const topLine = `<span style="color:${filledColor}">${'■'.repeat(top)}</span><span style="color:${emptyColor}">${'■'.repeat(10 - top)}</span>`;
            const bottomLine = `<span style="color:${filledColor}">${'■'.repeat(bottom)}</span><span style="color:${emptyColor}">${'■'.repeat(10 - bottom)}</span>`;

            return [topLine, bottomLine];
        }

        function statBar(val, color) {
            const total = 10;                          // ← 10 кубиков вместо 15
            const filled = Math.min(total, Math.floor(val / 5));  // ← 1 кубик = 5 очков
            const empty = total - filled;
            return `<span style="color:${color}">${'█'.repeat(filled)}</span><span class="color-gray">${'░'.repeat(empty)}</span> ${val}`;
        }

        function checkAchievements() {
            const unlocked = [];
            const A = gameState.achievements;
            const st = gameState.stats;
            const unlock = (key) => {
                A[key].unlocked = true;
                A[key].party = gameState.party_count;   // в какую партию получено
                unlocked.push(A[key]);
            };

            if (gameState.death_count >= 1 && !A["first_death"].unlocked) unlock("first_death");
            if (st.awareness  >= 50 && !A["awareness_50"].unlocked)  unlock("awareness_50");
            if (st.violations >= 10 && !A["violations_10"].unlocked) unlock("violations_10");
            if (st.morality   >= 30 && !A["moral_paragon"].unlocked) unlock("moral_paragon");
            if (gameState.rebirth_count >= 5 && !A["rebirth_5"].unlocked) unlock("rebirth_5");

            return unlocked;
        }

        // Проверяет и сразу выводит только что полученные достижения
        function announceAchievements() {
            const list = checkAchievements();
            list.forEach(ach => {
                print(`🏆 Получено достижение: ${ach.name} — ${ach.desc}`, 'color-magenta color-bold');
            });
            return list;
        }

        // Достижения, полученные за текущую партию (для Чистилища / режима запроса)
        function getPartyAchievements() {
            return Object.values(gameState.achievements || {})
                .filter(a => a.unlocked && a.party === gameState.party_count);
        }

        // Вывод для Чистилища: реплика ИИ КЗ + список. Вызывать в режиме запроса
        // ПОСЛЕ комментария по соотношению мрака и света.
        async function showPartyAchievements() {
            await aiSay('За эту партию вы получили следующие достижения:');
            const list = getPartyAchievements();
            if (!list.length) {
                print('— нет —', 'color-gray');
            } else {
                list.forEach(a => print(`🏆 ${a.name} — ${a.desc}`, 'color-magenta color-bold'));
            }
            print('');
        }

        function saveGame(silent) {
            const saveData = Object.assign({}, gameState, {
                visited_countries: Array.from(gameState.visited_countries),
                visited_cities: Array.from(gameState.visited_cities),
                visited_locations: Array.from(gameState.visited_locations)
            });
            localStorage.setItem(getSaveKey(), JSON.stringify(saveData));
            if (!silent) print('💾 Прогресс сохранён', 'color-green');
        }
        function loadGame() {
            const saved = localStorage.getItem(getSaveKey());
            if (saved) {
                const data = JSON.parse(saved);
                gameState = Object.assign({}, data, {
                    visited_countries: new Set(data.visited_countries || []),
                    visited_cities: new Set(data.visited_cities || []),
                    visited_locations: new Set(data.visited_locations || [])
                });
                delete gameState.illusion_level;   // устаревшее поле из старых сохранений
                if (!loadColorScheme() && gameState.color_scheme) storeColorScheme(gameState.color_scheme);
                return true;
            }
            return false;
        }

        function deleteSave() {
            localStorage.removeItem(getSaveKey());   // гамму (ключ ниже) не трогаем
        }

        // Цветовая гамма хранится отдельно от сохранения: она выбирается ДО регистрации,
        // поэтому не должна стираться вместе с ним.
        const COLOR_SCHEMES = ['violet_green', 'black_white'];
        function getColorKey() {
            return getSaveKey() + '_ColorScheme';
        }
        function loadColorScheme() {
            try {
                const v = localStorage.getItem(getColorKey());
                return COLOR_SCHEMES.includes(v) ? v : null;
            } catch (e) { return null; }
        }
        function storeColorScheme(v) {
            try { if (COLOR_SCHEMES.includes(v)) localStorage.setItem(getColorKey(), v); } catch (e) {}
        }

        // ==================== ВВОД/ВЫБОР ====================
        (function injectChoiceGreenStyle() {
            const st = document.createElement('style');
            st.id = 'choice-green-style';
            st.textContent = `
                .choice-btn.choice-green {
                    background: rgba(81, 207, 102, 0.22);
                    border-color: #51cf66;
                    color: #8ce99a;
                }
                .choice-btn.choice-green:hover { background: rgba(81, 207, 102, 0.40); }
            `;
            document.head.appendChild(st);
        })();
        // opts.greenIndex — индекс кнопки, которую нужно окрасить в зелёный
        function choiceInput(prompt, options, opts = {}) {
        return new Promise(resolve => {
            if (prompt) {
                print('', 'color-yellow');
                print(`${prompt}`, 'color-yellow');
            }
    
            const container = document.createElement('div');
            container.className = 'choice-buttons';
            const buttons = [];
    
            let locked = false;          // финальная блокировка: выбор уже принят
            let pending = [];            // нажатые индексы, ждущие подтверждения
            let commitTimer = null;      // таймер окна сбора нажатий
            let inputLocked = false;     // усталость: выбор пока недоступен
    
            function lockAllButtons() {
                document.querySelectorAll('.choice-btn').forEach(b => {
                    b.disabled = true;
                    b.style.pointerEvents = 'none';
                    b.style.opacity = '0.5';
                });
            }
    
            function cleanup() {
                window.removeEventListener('keydown', onKey);
                if (commitTimer) { clearTimeout(commitTimer); commitTimer = null; }
            }
    
            // Принять окончательное решение: один индекс из pending
            function commit() {
                if (locked) return;
                locked = true;
                cleanup();
    
                // случайный из нажатых
                const chosen = pending[Math.floor(Math.random() * pending.length)];
                const btn = buttons[chosen];
    
                // визуальный отклик
                btn.style.transition = 'background 0.1s, transform 0.1s, border-color 0.1s';
                btn.style.background = 'rgba(99, 230, 182, 0.4)';
                btn.style.borderColor = '#ffffff';
                btn.style.transform = 'scale(0.97)';
    
                setTimeout(() => {
                    btn.style.transform = '';
                    lockAllButtons();
                    resolve(chosen);
                }, 130);
            }
    
            // Регистрация нажатия (по цифре или по клику). Если locked — игнор.
            function registerChoice(i) {
                if (locked || inputLocked) return;
                if (!pending.includes(i)) pending.push(i);
    
                // Первое нажатие открывает короткое окно сбора.
                // Если игрок нажал вторую клавишу — она попадёт в pending.
                if (!commitTimer) {
                    commitTimer = setTimeout(commit, 120);
                }
            }
    
            function onKey(e) {
                if (locked || inputLocked) return;
                if (e.ctrlKey || e.altKey || e.metaKey) return;
    
                const n = parseInt(e.key, 10);
                if (isNaN(n) || n < 1 || n > buttons.length) return;
    
                e.preventDefault();
                registerChoice(n - 1);
            }
    
            options.forEach((opt, i) => {
                const btn = document.createElement('button');
                btn.className = 'choice-btn';
                if (opts.greenIndex === i) btn.classList.add('choice-green');
                btn.textContent = `[${i + 1}] ${opt}`;
                btn.onclick = () => registerChoice(i);
                container.appendChild(btn);
                buttons.push(btn);
            });
    
            output.appendChild(container);
            output.scrollTop = output.scrollHeight;

            // Усталость: первые delayMs миллисекунд кнопки выбора неактивны
            const delayMs = opts.delayMs || 0;
            if (delayMs > 0) {
                inputLocked = true;
                buttons.forEach(b => { b.disabled = true; b.style.opacity = '0.5'; b.style.pointerEvents = 'none'; });
                bgTimeout(() => {
                    inputLocked = false;
                    buttons.forEach(b => { b.disabled = false; b.style.opacity = ''; b.style.pointerEvents = ''; });
                }, delayMs);
            }

            window.addEventListener('keydown', onKey);
        });
        }

        function waitEnter(promptText = '') {
            return new Promise(resolve => {
                inputArea.style.display = 'flex';

                if (promptText) {
                    print(promptText, 'color-gray');
                }

                const handler = (e) => {
                    if (e.key === 'Enter') {
                        commandInput.removeEventListener('keydown', handler);
                        inputArea.style.display = 'none';
                        commandInput.blur();
                        resolve();
                    }
                };

                commandInput.addEventListener('keydown', handler);
                commandInput.focus();
            });
        }

        // ==================== РЕЖИМ ЗАПРОСА К ИИ + КАТ-СЦЕНА ВЫХОДА ====================

        // Нормализация ввода: нижний регистр, только буквы/цифры/пробелы, схлопнутые пробелы
        function normalizeText(t) {
            return (t || '')
                .toLowerCase()
                .replace(/ё/g, 'е')
                .replace(/[^a-zа-я0-9\s]/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        }

        // Ключевые фразы/слова, означающие желание выйти из иллюзорности
        const EXIT_PHRASES = [
            'можно выйти', 'выйти из иллюзорности', 'выйти из игры', 'хочу выйти',
            'не хочу играть', 'не хочу в это играть', 'не хочу жить в иллюзиях',
            'выпустите меня', 'выпусти меня', 'выпустите', 'выход из иллюзорности',
            'надоело играть', 'надоело жить', 'хочу выйти из этой жести'
        ];
        // «Сильные» слова, однозначно указывающие на желание выйти (без общих слов игры)
        const EXIT_STRONG_WORDS = ['выйти', 'выход', 'выпустите', 'выпусти', 'выпустить',
            'покинуть', 'покину', 'надоело'];

        // Определяем: это запрос на выход? Только явное намерение —
        // прямая фраза, сильная пара слов или высокая доля «сильных» слов выхода.
        function isExitRequest(raw) {
            const t = normalizeText(raw);
            if (!t) return false;

            // 1) прямое совпадение фраз выхода
            for (const p of EXIT_PHRASES) {
                if (t.includes(p)) return true;
            }

            // 2) сильные смысловые пары
            const hasStrong =
                (t.includes('выйти') && (t.includes('иллюз') || t.includes('игр') || t.includes('жест') || t.includes('это'))) ||
                (t.includes('не') && t.includes('хоч') && (t.includes('игр') || t.includes('это') || t.includes('жи'))) ||
                (t.includes('выпуст')) ||
                (t.includes('надоело') && (t.includes('игр') || t.includes('жи') || t.includes('иллюз')));
            if (hasStrong) return true;

            // 3) доля «сильных» слов выхода среди всех слов (обычные вопросы про игру сюда не попадают)
            const words = t.split(' ').filter(Boolean);
            if (words.length === 0) return false;
            let hits = 0;
            for (const w of words) {
                if (w.length < 4) continue;                       // короткие слова ("вы","не") не считаем
                if (EXIT_STRONG_WORDS.some(k => w.includes(k))) hits++;  // слово содержит ключ целиком
            }
            return (hits / words.length) >= 0.25 && hits >= 1;
        }

        // Подтверждение выхода: "да" + (хочу выйти | надоело играть | надоело жить в иллюзиях)
        function isExitConfirm(raw) {
            const t = normalizeText(raw);
            if (!t) return false;
            if (!/(^|\s)да(\s|$)/.test(t) && !t.startsWith('да')) return false;
            return t.includes('хочу выйти') || t.includes('надоело играть') ||
                   t.includes('надоело жить') || t.includes('надоело') || t.includes('выйти');
        }

        // Осмысленность: есть ли гласные и разумная структура (иначе — спам-набор)
        function isGibberish(raw) {
            const t = normalizeText(raw);
            if (!t) return true;
            const compact = t.replace(/\s/g, '');
            if (compact.length < 2) return true;

            const cyr = (compact.match(/[а-я]/g) || []).length;
            const lat = (compact.match(/[a-z]/g) || []).length;
            const digits = (compact.match(/[0-9]/g) || []).length;

            // почти всё цифры -> спам
            if (digits / compact.length > 0.5) return true;
            // латиница в русскоязычной игре без единого русского слова -> набор
            if (lat > 0 && cyr === 0) return true;
            // одна буква размножена ("аааааа")
            if (/^(.)\1{4,}$/.test(compact)) return true;

            if (cyr > 0) {
                const vowels = (compact.match(/[аеиоуыэюя]/g) || []).length;
                // нет гласных при длине > 3 -> набор согласных
                if (vowels === 0 && cyr > 3) return true;
                // доля гласных слишком мала для осмысленной русской речи
                if (vowels / cyr < 0.15) return true;
            }
            return false;
        }

        // ---------- Ввод в режиме запроса к ИИ ----------
        // Возвращает Promise<{type:'text'|'continue', value:string}>
        function exitModeInput(hintText) {
            return new Promise(resolve => {
                inputArea.style.display = 'flex';
                inputHint.textContent = hintText;
                commandInput.classList.add('color-exit-input');
                commandInput.value = '';

                const btnRow = document.createElement('div');
                btnRow.className = 'choice-buttons';
                const btn = document.createElement('button');
                btn.className = 'choice-btn';
                btn.textContent = '[1] Продолжить игру';
                btnRow.appendChild(btn);
                output.appendChild(btnRow);
                output.scrollTop = output.scrollHeight;

                function cleanup() {
                    commandInput.removeEventListener('keydown', onKey);
                    btn.onclick = null;
                    btnRow.remove();
                    commandInput.classList.remove('color-exit-input');
                    activeExitInputAbort = null;
                    injectExitInput = null;
                }
                function onKey(e) {
                    if (e.key === 'Enter') {
                        const v = commandInput.value.trim();
                        if (!v) return;
                        commandInput.value = '';
                        cleanup();
                        resolve({ type: 'text', value: v });
                    }
                }
                btn.onclick = () => { cleanup(); resolve({ type: 'continue', value: '' }); };
                // Таймер может форсировать назначение — тогда прерываем ожидание ввода
                activeExitInputAbort = () => { cleanup(); resolve({ type: 'abort', value: '' }); };
                // Кнопка панели команд = то же самое, что набрать команду и нажать Enter
                injectExitInput = (value) => { cleanup(); resolve({ type: 'text', value }); };

                commandInput.addEventListener('keydown', onKey);
                commandInput.focus();
            });
        }

        // ---------- Подтверждение выхода: кнопка "Да" + строка ----------
        function exitConfirmInput() {
            return new Promise(resolve => {
                inputArea.style.display = 'flex';
                inputHint.textContent = 'Подтвердите: введите «Да, хочу выйти», либо нажмите кнопку';
                commandInput.classList.add('color-exit-input');
                commandInput.value = '';

                const btnRow = document.createElement('div');
                btnRow.className = 'choice-buttons';
                const btn = document.createElement('button');
                btn.className = 'choice-btn';
                btn.textContent = '[1] Да';
                btnRow.appendChild(btn);
                output.appendChild(btnRow);
                output.scrollTop = output.scrollHeight;

                function cleanup() {
                    commandInput.removeEventListener('keydown', onKey);
                    btn.onclick = null;
                    btnRow.remove();
                    commandInput.classList.remove('color-exit-input');
                }
                function onKey(e) {
                    if (e.key === 'Enter') {
                        const v = commandInput.value.trim();
                        if (!v) return;
                        commandInput.value = '';
                        if (isExitConfirm(v)) { cleanup(); resolve(true); }
                        else { cleanup(); resolve(false); }
                    }
                }
                btn.onclick = () => { cleanup(); resolve(true); };

                commandInput.addEventListener('keydown', onKey);
                commandInput.focus();
            });
        }

        async function loadVersion() {
            try {
                // Запрашиваем файл VERSION.json (с кэш-бастингом, чтобы не брало старую версию)
                const response = await fetch('version.json?t=' + Date.now());
                if (!response.ok) throw new Error('Файл версии не найден');
                
                const data = await response.json();

                currentVersion = data.version; 
                
                // Вставляем версию в HTML
                const versionEl = document.getElementById('game-version');
                if (versionEl) {
                    versionEl.textContent = `v${data.version}`;
                }
            } catch (error) {
                console.warn('Не удалось загрузить версию:', error);
                // Если файла нет (например, при локальном запуске без сервера), пишем дефолт
                const versionEl = document.getElementById('game-version');
                if (versionEl) versionEl.textContent = 'v0.3.7-dev';
            }
        }

        // Запускаем загрузку версии при старте
        loadVersion();

        // ==================== ТАЙМЕР ЧИСТИЛИЩА ====================
        // Всего 200 сек (3:20). Показ с самого начала (уже <= 3:20).
        // <=20с и >10с: авто-назначение партии. <=10с: отсчёт как перед партией (10с).
        let purgatoryTimer = {
            remaining: 480,
            intervalId: null,
            expired: false,
            autoAssigned: false,
            warned3min: false,
            onExpire: null
        };

        function fmtTime(sec) {
            const m = Math.floor(sec / 60);
            const s = sec % 60;
            return `${m}:${s.toString().padStart(2, '0')}`;
        }

        function startPurgatoryTimer(onAutoAssign) {
            const el = document.getElementById('purgatory-timer');
            purgatoryTimer.remaining = 480; // Сбрасываем на 8 минут при старте
            purgatoryTimer.expired = false;
            purgatoryTimer.autoAssigned = false;
            purgatoryTimer.warned3min = false;
            purgatoryTimer.onExpire = onAutoAssign;
            
            // Изначально таймер скрыт
            el.style.display = 'none'; 

            // Считаем по реальным часам, а не по числу тиков: в фоновой вкладке setInterval замедляется
            const endAt = Date.now() + purgatoryTimer.remaining * 1000;
            let warned200 = false;
            const tick = () => {
                purgatoryTimer.remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));

                // ФИШКА: Показываем таймер только когда осталось <= 200 секунд (3:20)
                if (purgatoryTimer.remaining <= 200) {
                    el.style.display = 'block';
                    purgatoryTimer.warned3min = true;
                    el.textContent = `Время в Чистилище: ${fmtTime(purgatoryTimer.remaining)}`;
                    if (!warned200) {
                        warned200 = true;
                        aiSay('Извините! Время пребывания в Чистилище ограничено. Осталось 3 минуты и 20 секунд. Вы хотите продолжить игру или задать какой нибудь вопрос?');
                    }
                }
                // За 20с до истечения — автоматически назначаем иллюзорность
                if (purgatoryTimer.remaining <= 20 && !purgatoryTimer.autoAssigned) {
                    purgatoryTimer.autoAssigned = true;
                    stopPurgatoryTimer();
                    if (typeof purgatoryTimer.onExpire === 'function') {
                        purgatoryTimer.onExpire();
                    }
                    if (typeof activeExitInputAbort === 'function') {
                        activeExitInputAbort();  // прерываем ожидание ввода игрока
                    }
                }
            };
            // Тик раз в секунду через таймер Worker (в фоне основной setInterval замедляется)
            const scheduleTick = () => {
                purgatoryTimer.intervalId = bgTimeout(() => {
                    if (!purgatoryTimer.intervalId) return;
                    tick();
                    if (purgatoryTimer.intervalId) scheduleTick();
                }, 1000);
            };
            scheduleTick();
            purgatoryTimer.tick = tick;
        }

        function stopPurgatoryTimer() {
            if (purgatoryTimer.intervalId) {
                bgClear(purgatoryTimer.intervalId);
                purgatoryTimer.intervalId = null;
            }
            const el = document.getElementById('purgatory-timer');
            if (el) el.style.display = 'none';
        }

        // истёк ли таймер (для выбора длительности отсчёта: 10с вместо 5с)
        function timerExpired() {
            return purgatoryTimer.autoAssigned === true;
        }

        // ==================== СЦЕНЫ ====================
        async function chooseColorScheme() {
            //cls();
            header('ВЫБОР СТИЛЯ');

            print('\nИИ Корабля Земля: Выберите визуальный стиль отображения баланса.\n', 'color-cyan');

            print('  1. Классический', 'color-magenta');
            print('     Мрак: ■■■░░░ (Фиолетовый)');
            print('     Свет: ■■■░░░ (Зелёный)\n');

            print('  2. Монохромный', 'color-gray');
            print('     Мрак: ■■■░░░ (Чёрный)');
            print('     Свет: ■■■░░░ (Белый)\n');

            const idx = await choiceInput("Нажмите на номер варианта (1 или 2):", ["Классический", "Монохромный"]);
            return idx === 1 ? "black_white" : "violet_green";
        }

        async function partyAssignment() {
            //cls();
            header(' НАЗНАЧЕНИЕ ПАРТИИ ');

            await aiSay('Анализирую доступные иллюзорности в диапазоне 4995–5005...');
            print('');
            await sleep(800);

            gameState.party_number = Math.floor(Math.random() * 11) + 4995;
            gameState.party_count = gameState.rebirth_count + 1;
            gameState.is_first_party = gameState.party_count === 1;

            const scenario = ILLUSION_SCENARIOS[Math.floor(Math.random() * ILLUSION_SCENARIOS.length)];
            const family = buildFamilyString(scenario[0]);
            gameState.scenario = [family, scenario[1], scenario[2]];
            gameState.country = scenario[2];

            const loc = getRandomLocation(gameState.country);
            gameState.city = loc.city;
            gameState.location = loc.address;
            gameState.settlement_type = SETTLEMENT_TYPES[Math.floor(Math.random() * SETTLEMENT_TYPES.length)];

            // Вектор партии
            if (gameState.light > gameState.darkness) {
                gameState.party_direction = 'ascend';
            } else if (gameState.darkness > gameState.light) {
                gameState.party_direction = 'descend';
            } else {
                gameState.party_direction = 'neutral';
            }

            // Спрайт улицы/двора
            showSprite('street');

            await aiSay(`Назначена иллюзорность #${gameState.party_number}.`);
            await aiSay(`Партия #${gameState.party_count}.`);
            
            if (!isFirstParty()) {
                await aiSay(`Вектор партии: ${directionDisplay(gameState.party_direction)}.`);
            }
            
            await aiSay(`Вы начнёте партию в ${family}, ${scenario[1]} год, ${countryName(gameState.country)}.`);
            print('');
            await sleep(300);

            const dive = timerExpired() ? 10 : 5;
            await aiSay(`Погружение через ${dive} секунд. Память о регистрации будет стёрта.`);
            await aiSay('Сознание сохранит следы.');
            print('');

            for (let i = dive; i > 0; i--) {
                printHTML(`<span class="color-red color-bold">  ${i}...</span>`);
                await sleep(1000);
            }

            print('');
            print('Платформа под вами гаснет.', 'color-gray');
            print('Зелёные частицы рассеиваются.', 'color-gray');
            print('Вы падаете...', 'color-gray');
            print('');
            await sleep(500);

            hideSprite();
            return createAvatar();
        }

        function showHUD() {
            const [family, year, country] = gameState.scenario;

            const lines = [
                `<div class="hud-line color-cyan color-bold">■ Партия: #${gameState.party_count} ■</div>`,
                `<div class="hud-line">${familyDisplay(family)}, ${year}, ${countryName(country)}</div>`,
                `<div class="hud-line">Аватар: ${gameState.avatar_name} | Возраст: ${formatAge(gameState.age)} | Смертей: ${gameState.death_count}</div>`,
                `<div class="hud-line">Осознанность: ${gameState.stats.awareness} | Нарушения: ${gameState.stats.violations}</div>`,
            ];
            printHTML(`<div class="hud-header">${lines.join('')}</div>`);
        }

        function showProfile() {
            //cls();
            header(' ПРОФИЛЬ ');

            const [family, year, country] = gameState.scenario;

            const rows = [
                ['ID:', gameState.consciousness_id],
                ['Аватар:', gameState.avatar_name],
                ['Партия:', `#${gameState.party_count}`],
                ['Иллюзорность:', `#${gameState.party_number}`],
                ['Старт:', `${familyDisplay(family)}, ${year}, ${countryName(country)}`],
                ['Локация:', `${gameState.city} (${gameState.settlement_type})`],
                ['Адрес:', gameState.location],
                ['Возраст:', `${formatAge(gameState.age)}`],
                ['Перерождения:', gameState.rebirth_count],
                ['Смертей:', gameState.death_count],
            ];        

            let html = '<div class="info-grid">';
            rows.forEach(([label, value]) => {
                html += `<div class="info-row"><span class="info-label">${label}</span><span class="info-value">${value}</span></div>`;
            });
            html += '</div>';
        
            printHTML(html);
            divider();

        if (!isFirstParty()) {
            print(`  Вектор: ${directionDisplay(gameState.party_direction)}`, 'color-gray');
            divider();
        }
            print(`  Посещено стран: ${gameState.visited_countries.size}/${Object.keys(LOCATIONS).length}`, 'color-gray');
            print('');
        }

        // Чистое изменение стата за партию: плюсы и минусы суммируются,
        // поэтому перевесивший минус показывается вместо плюса (и наоборот)
        function statDelta(key) {
            const st = gameState.start_stats;
            if (!st || st[key] === undefined) return null;
            return gameState.stats[key] - st[key];
        }

        function deltaCell(d) {
            if (d === null || d === 0) return '<span class="color-gray">±0</span>';
            return d > 0
                ? `<span class="color-green">+${d}</span>`
                : `<span class="color-red">−${Math.abs(d)}</span>`;
        }

        // withDelta = true — слева от шкал колонка изменений за партию (для Чистилища)
        function showStats(withDelta = false) {
            header(' СТАТИСТИКА ');

            const s = gameState.stats;
            const statRows = [
                ['intellect',  'Интеллект',    '#74c0fc'],
                ['morality',   'Мораль',       '#51cf66'],
                ['emotions',   'Эмоции',       '#fcc419'],
                ['awareness',  'Осознанность', '#cc5de8'],
                ['violations', 'Нарушения',    '#ff6b6b'],
            ];
            const tbody = statRows.map(([key, label, color]) => {
                const val = s[key];
                const total = 10;
                const filled = Math.min(total, Math.floor(val / 5));
                const bar = `<span style="color:${color}">${'█'.repeat(filled)}</span><span class="color-gray">${'░'.repeat(total - filled)}</span>`;
                const dCell = withDelta ? `<td class="stats-delta">${deltaCell(statDelta(key))}</td>` : '';
                return `<tr><th scope="row">${label}</th>${dCell}<td class="stats-bar">${bar}</td><td class="stats-val">${val}</td></tr>`;
            }).join('');
            printHTML(`<table class="stats-table"><tbody>${tbody}</tbody></table>`);
            divider();
        if (!isFirstParty()) {
            print(`  Вектор: ${directionDisplay(gameState.party_direction)}`, 'color-gray');
            divider();
            }
        }

        function showInventory() {
            //cls();
            header(' ИНВЕНТАРЬ ');

            if (!gameState.inventory.length) {
                print('  (пусто)', 'color-gray');
            } else {
                gameState.inventory.forEach(item => {
                    print(`  • ${item}`);
                });
            }
            showHUD();
            print('');
        }

        function showAchievements() {
            //cls();
            header(' ДОСТИЖЕНИЯ ');

            let found = false;
            for (const key in gameState.achievements) {
                const ach = gameState.achievements[key];
                if (ach.unlocked) {
                    print(`🏆 ${ach.name} — ${ach.desc}`, 'color-magenta color-bold');
                    found = true;
                }
            }
            showHUD();
            print('');

            if (!found) {
                print('Нет открытых достижений', 'color-gray');
            }
            print('');
        }

        async function checkAgeMilestones() {
            if (gameState.age < 16) return;
            if (gameState.tutorial_active) return;
        
            // Однократное уведомление об открытии работы
            if (!gameState.workUnlockedNotificationShown) {
                gameState.workUnlockedNotificationShown = true;
                gameState.workHighlightActive = true;
                gameState.workHighlightUses = 0;
        
                header(' НОВАЯ ФУНКЦИЯ ');
        
                await aiSay(TUTORIAL_TEXT.age16);
        
                print('');
            }
        }
        
        function showHelp() {
            header(' СПРАВКА ');
            const commands = [
                ['help', 'Эта справка'],
                ['profile', 'Профиль персонажа'],
                ['stats', 'Статистика'],
                ['explore', 'Исследовать местность'],
                ['sleep', 'Спать'],
                ['inventory', 'Инвентарь'],
                ['info', 'Об игре и авторе'],
                ['save', 'Сохранить игру'],
            ];
            
            // Добавляем work только если возраст 16+
            if (gameState.age >= 16) {
                let workLabel = 'work';
                // Если нужно показать выделение
                if (gameState.workHighlightActive) {
                    // Мы не меняем саму метку здесь, мы добавим класс позже при рендере
                    workLabel = 'work'; 
                }
                // Вставляем work после explore (индекс 3, значит вставляем на 4-ю позицию)
                commands.splice(4, 0, [workLabel, 'Работать']);
            }
    
            let html = '<div class="help-grid">';
            
            commands.forEach(([cmd, desc]) => {
                // Проверяем, нужно ли выделить именно эту строку
                // Выделяем только если активен флаг и это команда work
                let isHighlight = (cmd === 'work' && gameState.workHighlightActive);
                
                let rowClass = isHighlight ? 'help-row highlighted-row' : 'help-row';
                
                // Плашка "Новое" только если выделено
                let badgeHtml = isHighlight ? '<span class="new-badge">Новое</span>' : '';
                
                html += `<div class="${rowClass}">`;
                
                html += `<span class="help-cmd">${cmd}</span>`;
                html += `<span class="help-arrow">→</span>`;
                html += `<span class="help-desc">${desc}${badgeHtml}</span>`;
                html += `</div>`;
            });
            
            html += '</div>';
            printHTML(html);
            print('');
        }

        function info() {
            divider()
            printHTML(`<b>Версия игры:</b> v${currentVersion}`, 'color-cyan');
            printHTML(''); // Пустая строка для отступа
            printHTML("Игра ИЛЛЮЗGAME запущена в разработку 19.08.2026 и развивается с участием нескольких нейросетей: Kimi, Claude, Chat GPT, DeepSeek, Qwen, причем полностью на бесплатных тарифах.")
            printHTML("Нейросети не задают ОР, а лишь реализуют его!!! На момент 19 сентября: Сегодня, 19.09., ИГРЕ ИСПОЛНИЛСЯ МЕСЯЦ!")
            printHTML("Я вкладываю душу в опрятность UI, в логику и в целом стремлюсь улучшать UX. Состою в Ковчеге, Тайне, Красном Рынке, мой тг - @slava_kos_2006, а ник на GitHub - Developer151")
        }

        async function applyEffects(effects) {
            for (const [stat, delta] of Object.entries(effects)) {
                if (stat === 'morality') continue;   // ← мораль теперь производная
                if (gameState.stats.hasOwnProperty(stat)) {
                    gameState.stats[stat] = Math.max(0, gameState.stats[stat] + delta);
                    const color = delta > 0 ? '#51cf66' : delta < 0 ? '#ff6b6b' : '#868e96';
                    const sign = delta > 0 ? '+' : '';
                    printHTML(`  ${stat.charAt(0).toUpperCase() + stat.slice(1)}: <span style="color:${color}">${sign}${delta}</span>`);
                }
            }
            recalcMorality();   // ← пересчитываем мораль по новому балансу
        }

        function recalcMorality() {
          gameState.stats.morality = Math.round(gameState.light / 4);
        }

        function updateDarknessLightByAction(effects) {
            // Обновляем соотношение мрака и света по совершенным действиям
            let totalChange = 0;

            if (effects.morality) totalChange += effects.morality * 2;
            if (effects.violations) totalChange -= effects.violations * 3;
            if (effects.awareness) totalChange += effects.awareness;

            if (totalChange > 0) {
                // Хорошее дело - увеличиваем свет
                gameState.light = Math.min(100, gameState.light + Math.abs(totalChange));
                gameState.darkness = 100 - gameState.light;
            } else if (totalChange < 0) {
                // Плохое дело - увеличиваем мрак
                gameState.darkness = Math.min(100, gameState.darkness + Math.abs(totalChange));
                gameState.light = 100 - gameState.darkness;
            }

                recalcMorality();

            // Проверка на полную заполненность шкалы
            if (gameState.darkness >= 100 || gameState.light >= 100) {
            }
            return false;
        }

        // ==================== РАБОТА В ФОНОВОЙ ВКЛАДКЕ ====================
        // Скрытая вкладка: requestAnimationFrame полностью замораживается, а setTimeout в основном
        // потоке замедляется (до одного срабатывания в секунду и реже). Поэтому все паузы, печать и
        // анимации сцен считают время через таймеры Web Worker — они не замедляются, и кат-сцены
        // идут с обычной скоростью даже на фоне. Если Worker недоступен — обычный setTimeout.
        const BgTimer = (() => {
            const pending = new Map();   // id -> { cb, ms, at, fallbackId }
            let worker = null, ready = false, seq = 0;

            function viaTimeout(id) {
                const e = pending.get(id);
                if (!e) return;
                const left = Math.max(0, e.ms - (performance.now() - e.at));
                e.fallbackId = setTimeout(() => fire(id), left);
            }
            function fire(id) {
                const e = pending.get(id);
                if (!e) return;
                pending.delete(id);
                e.cb();
            }
            function fallbackAll() {
                ready = false;
                pending.forEach((e, id) => { if (e.fallbackId == null) viaTimeout(id); });
            }

            try {
                const src = 'self.onmessage=function(e){var d=e.data;' +
                    'if(d.t==="set"){setTimeout(function(){self.postMessage({id:d.id});},d.ms);}};' +
                    'self.postMessage({ready:true});';
                const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
                worker = new Worker(url);
                worker.onmessage = (ev) => {
                    if (ev.data && ev.data.ready) { ready = true; return; }
                    if (ev.data && ev.data.id != null) fire(ev.data.id);
                };
                worker.onerror = () => { worker = null; fallbackAll(); };
            } catch (err) { worker = null; }

            return {
                // Возвращает объект-handle (всегда «истинный»), его принимает clear()
                set(cb, ms) {
                    const id = ++seq;
                    const e = { cb, ms: Math.max(0, ms || 0), at: performance.now(), fallbackId: null };
                    pending.set(id, e);
                    if (worker && ready) worker.postMessage({ t: 'set', id, ms: e.ms });
                    else viaTimeout(id);
                    return { id };
                },
                clear(handle) {
                    if (!handle) return;
                    const e = pending.get(handle.id);
                    if (e && e.fallbackId != null) clearTimeout(e.fallbackId);
                    pending.delete(handle.id);
                }
            };
        })();

        const bgTimeout = (cb, ms) => BgTimer.set(cb, ms);
        const bgClear = (h) => BgTimer.clear(h);

        function sleep(ms) {
            return new Promise(resolve => {
                if (!(ms > 0)) { resolve(); return; }
                bgTimeout(resolve, ms);
            });
        }

        // При возврате на вкладку сразу пересчитать таймер Чистилища (он считает по реальным часам)
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && typeof purgatoryTimer !== 'undefined'
                && purgatoryTimer.intervalId && purgatoryTimer.tick) {
                purgatoryTimer.tick();
            }
        });

        // Кадр анимации: на видимой вкладке — requestAnimationFrame, а если вкладка скрыта и rAF
        // заморожен, кадр приходит от таймера Worker (~20 раз в секунду). Анимации считаются по
        // реальному времени, поэтому длительность одинакова и на фоне, и на экране.
        function nextFrame(cb) {
            let done = false, t = null;
            const run = () => {
                if (done) return;
                done = true;
                if (t) bgClear(t);
                cb(performance.now());
            };
            requestAnimationFrame(run);
            t = bgTimeout(run, document.hidden ? 50 : 250);
        }

        // ==================== УСТАЛОСТЬ (перенесено из fatigue.js) ====================
        // Счётчик n — число действий explore/work подряд без сна. Чем больше n,
        // тем дольше «раскачка» перед командой и тем дольше недоступен выбор;
        // с 7-го действия появляется шанс «полусна». Команда sleep обнуляет всё.

        function getFatigue() {
            if (!gameState.fatigue || typeof gameState.fatigue.n !== 'number') {
                gameState.fatigue = { n: 0, cmd: 0, choice: 0 };
            }
            return gameState.fatigue;
        }

        function getFatigueHints() {
            if (!gameState.fatigueHints) gameState.fatigueHints = { a: false, b: false };
            return gameState.fatigueHints;
        }

        function fatigueReset() {
            gameState.fatigue = { n: 0, cmd: 0, choice: 0 };
        }

        const fatigueRound = (x) => Math.round(x * 1000) / 1000;

        // Состояние усталости на следующем действии (n -> n+1):
        //  3-е действие: 1,0 с до запуска команды и 2,0 с на выбор;
        //  4–6: линейно до 2,0 / 3,5 с; 7–15: по +1 с к обеим; дальше потолок.
        function fatigueNext(f) {
            const n = f.n + 1;
            let cmd = f.cmd, choice = f.choice;
            if (n === 3) { cmd = 1; choice = 2; }
            else if (n > 3 && n <= 6) { cmd += 1 / 3; choice += 0.5; }
            else if (n >= 7 && n <= 15) { cmd += 1; choice += 1; }
            return { n, cmd: fatigueRound(cmd), choice: fatigueRound(choice) };
        }

        // Шанс полусна: 7-е действие — 5%, 8-е — 10%, с 9-го — 20%.
        function napChance(n) {
            if (n < 7) return 0;
            if (n === 7) return 0.05;
            if (n === 8) return 0.10;
            return 0.20;
        }

        // Вызывается в начале explore/work. Ждёт «раскачку» перед запуском команды
        // и бросает кубик на полусон. Возвращает { napped, choiceMs }: napped —
        // действие заменено полусном; choiceMs — сколько миллисекунд кнопки
        // выбора остаются недоступны.
        async function fatigueBeginAction() {
            const f = getFatigue();
            const next = fatigueNext(f);

            if (next.cmd > 0) {
                print('…', 'color-gray');
                await sleep(next.cmd * 1000);
            }

            const chance = napChance(next.n);
            if (chance > 0 && Math.random() < chance) {
                print(FATIGUE_TEXT.nap, 'color-violet');
                print('');
                // полусон срезает накопленные секунды наполовину; возраст не тратится, счётчик не растёт
                f.cmd = fatigueRound(f.cmd / 2);
                f.choice = fatigueRound(f.choice / 2);
                return { napped: true, choiceMs: 0 };
            }

            gameState.fatigue = next;
            // подсказки об усталости (в обучении их озвучивает tutorial.js)
            if (!gameState.tutorial_active) await fatigueHints();
            return { napped: false, choiceMs: Math.round(next.choice * 1000) };
        }

        // Подсказки ИИ КЗ на 3-м и 6-м действии: один раз за партию
        async function fatigueHints() {
            const f = getFatigue();
            const h = getFatigueHints();
            if (f.n >= 3 && !h.a) {
                h.a = true;
                await aiSay(FATIGUE_TEXT.a);
                print('');
            }
            if (f.n >= 6 && !h.b) {
                h.b = true;
                await aiSay(FATIGUE_TEXT.b);
                await aiSay(FATIGUE_TEXT.sleep);
                print('');
            }
        }

        // ==================== ОБРАБОТКА КОМАНД ====================
        const COMMANDS = [
            "help", "profile", "stats", "explore", "work",
            "sleep", "inventory", "achieve",
            "save", "info"
        ];

        function findCommand(cmdInput) {
            if (!cmdInput) return null;

            cmdInput = cmdInput.trim().toLowerCase();

            if (COMMANDS.includes(cmdInput)) return cmdInput;

            const matches = COMMANDS.filter(c => c.startsWith(cmdInput));

            if (matches.length === 1) return matches[0];
            if (matches.length > 1) {
                print(`Неоднозначный ввод. Возможные варианты: ${matches.join(', ')}`, 'color-yellow');
                return null;
            }
            return null;
        }

        async function processCommand(cmd) {
            if (isBusy) return;
            isBusy = true;
            stopTyping();
        
            inputArea.style.display = 'none';
            commandInput.blur();
        
            document.querySelectorAll('.choice-btn').forEach(b => {
                b.disabled = true;
                b.style.opacity = '0.4';
                b.style.pointerEvents = 'none';
            });
        
            try {
                // Обучение: команды не из белого списка ИИ КЗ объясняет и пропускает
                if (!(await tutorialGate(cmd))) {
                    return;
                }
                
                switch(cmd) {
                    case 'help':
                        showHelp();
                        break;
                    case 'profile':
                        showProfile();
                        break;
                    case 'stats':
                        showStats();
                        break;
                    case 'explore':
                        await explore();
                        break;
                    case 'work':
                        if (gameState.age < 16) {
                            print('Вы должны прожить до 16 лет для открытия команды', 'color-red');
                            await sleep(1000);
                        } else {
                            gameState.workHighlightActive = false;
                            await work();
                            }
                        break;
                    case 'sleep':
                        await sleepFunc();
                        break;
                    case 'inventory':
                        showInventory();
                        break;
                    case 'achieve':
                        if (gameState.in_purgatory) {
                            showAchievements();
                        } else {
                            print('Достижения можно посмотреть только в Чистилище.', 'color-gray');
                            await sleep(1000);
                        }
                        break;
                    case 'save':
                        saveGame();
                        await sleep(1000);
                        break;
                    case 'info':
                        info();
                        break;
                    default:
                        print('Неизвестная команда. Введи help для справки.', 'color-red');
                        await sleep(1000);
                }
                if (gameState.alive && !gameState.in_purgatory) announceAchievements();
            } finally {
                isBusy = false;
                commandInput.value = '';
                if (currentScene === 'main' && gameState.alive && !gameState.in_purgatory) {
                    showInputLine();
                    commandInput.focus();
                }
            }
        }

        // ==================== ЗАПУСК ИГРЫ ====================
        async function initGame() {
            commandInput.addEventListener('keydown', async (e) => {
                // Пока активна модальная сцена (режим запроса, waitEnter, выбор) —
                // ввод обрабатывают их собственные слушатели, командный парсер молчит.
                if (isBusy) return;
                if (e.key === 'Enter' && commandInput.value.trim()) {
                    const cmd = findCommand(commandInput.value);
                    if (cmd) {
                        await processCommand(cmd);
                    } else if (commandInput.value.trim() !== '') {
                        print('Неизвестная команда. Введи help для справки.', 'color-red');
                        commandInput.value = '';
                    }
                }
            });

            aiSayColor = 'color-lime';   // на случай, если цвет реплик остался от кат-сцены выхода
            let reuseScheme = null;      // гамма, которую нужно подтянуть без вопроса (после ошибки сохранения)
            let askScheme = false;       // true — игрок выбрал «Новая игра»: гамму предлагаем выбрать заново

            // Проверка сохранения
            if (loadGame()) {
                print(`💾 Найдено сохранение: ${gameState.consciousness_id}`, 'color-green');
                await aiSay('Обнаружено сохранение, продолжайте наслаждаться партией в иллюзорности с последнего момента или начните путь в иллюзорностях с нуля, прежнее сохранение будет стерто.');

                const idx = await choiceInput('', ['Продолжить', 'Новая игра'], { greenIndex: 0 });

                if (idx === 1) {
                    // Новая игра: сохранение стирается, гамма выбирается заново
                    deleteSave();
                    gameState = freshGameState();
                    askScheme = true;
                } else if (idx === null) {
                    print('До встречи.', 'color-gray');
                    return;
                } else if (gameState.exited_illusion) {
                    // Сохранение сделано перед кат-сценой выхода — применить его нельзя
                    reuseScheme = gameState.color_scheme || loadColorScheme();
                    deleteSave();
                    gameState = freshGameState();
                    print('');
                    await aiSay('Извините, произошла ошибка, ваше сохранение было утеряно, Персонал Корабля Земля решит эту проблему, запускаю новую регистрацию.');
                    print('');
                    await sleep(800);
                }
            }

            if (!gameState.consciousness_id) {
                // Гамма вне стираемых данных: после ошибки сохранения и при пустом сохранении берём прежнюю,
                // спрашиваем только при первом запуске и после «Новая игра».
                const scheme = reuseScheme || (askScheme ? null : loadColorScheme());
                gameState.color_scheme = scheme || await chooseColorScheme();
                storeColorScheme(gameState.color_scheme);
                print('');
                await sleep(500);
                await registrationScene();
            } else {
                // ИСПРАВЛЕНИЕ: Если игра загружена из сохранения, мы НЕ вызываем createAvatar() (он сбрасывает возраст),
                // а просто восстанавливаем интерфейс и продолжаем с того же места!
                header(' ЗАГРУЗКА ПАРТИИ ');
                print('Сознание успешно восстановлено из резервной копии.', 'color-green');
                print(`Партия: #${gameState.party_count} | Аватар: ${gameState.avatar_name} | Возраст: ${formatAge(gameState.age)} | Смертей: ${gameState.death_count}`, 'color-cyan');
                print(`Осознанность: ${gameState.stats.awareness} | Нарушения: ${gameState.stats.violations}`, 'color-cyan');
                print('');
                
                gameState.alive = true;
                gameState.in_purgatory = false;
                currentScene = 'main';

                if (gameState.tutorial_active) {
                    // Вышли посреди обучения: аватар возвращается к рождению,
                    // обучение начинается заново (шаг обучения не сохраняется)
                    resetAvatarToBirth();
                    await startTutorial();
                } else {
                    showHUD();
                    inputArea.style.display = 'flex';
                    commandInput.focus();
                }
            }
            }

        // Запуск при загрузке страницы
        window.onload = async () => {
            await playIntroSplash();
            await initGame();
        };
