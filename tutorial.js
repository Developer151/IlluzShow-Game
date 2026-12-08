// ОБУЧЕНИЕ (первая партия)
// ИИ КЗ ведёт нового игрока по основам: фразы с «нажмите на экран или на пробел…»,
// белый список команд, обучающие события для первых трёх explore. Тексты и события — в data.js.
// Классический скрипт: функции общие для всей игры.
//
// Состояние: gameState.tutorial_active (в сохранении) и tut (только в памяти). Шаг обучения НЕ сохраняется:
// если игрок вышел посреди обучения, при следующем открытии оно начинается с начала.

let tut = null;   // { exploreN, allowed:Set<команда> }

// Первая партия (она же обучающая): в ней не работает баланс Мрака/Света, не показывается вектор
function isFirstParty() {
    return gameState.is_first_party ?? (gameState.party_count === 1);
}
function ensureTutorialStyle() {
    if (document.getElementById('tutorial-style')) return;
    const st = document.createElement('style');
    st.id = 'tutorial-style';
    st.textContent = `
        #tutorial-continue {
            padding: 14px 12px;
            text-align: center;
            color: #63e6be;
            background: rgba(5, 3, 11, 0.9);
            border-top: 1px dashed #63e6be;
            cursor: pointer;
            user-select: none;
            animation: tutorialPulse 1.6s ease-in-out infinite;
        }
        @keyframes tutorialPulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
    `;
    document.head.appendChild(st);
}

// «нажмите на экран или на пробел для продолжения» — вместо командной строки.
// Продолжение: клик/тап по экрану, пробел или Enter.
function tutorialWaitContinue() {
    return new Promise(resolve => {
        ensureTutorialStyle();
        inputArea.style.display = 'none';
        commandInput.blur();

        const el = document.createElement('div');
        el.id = 'tutorial-continue';
        el.textContent = TUTORIAL_TEXT.continuePrompt;
        inputArea.parentNode.insertBefore(el, inputArea);
        output.scrollTop = output.scrollHeight;

        const armedAt = performance.now() + 250;   // защита от «хвоста» предыдущего нажатия
        function done(e) {
            if (performance.now() < armedAt) return;
            if (e.type === 'keydown') {
                if (!(e.code === 'Space' || e.key === ' ' || e.key === 'Enter')) return;
                e.preventDefault();
            }
            window.removeEventListener('keydown', done);
            window.removeEventListener('mousedown', done);
            window.removeEventListener('touchstart', done);
            el.remove();
            resolve();
        }
        window.addEventListener('keydown', done);
        window.addEventListener('mousedown', done);
        window.addEventListener('touchstart', done, { passive: true });
    });
}

// Реплика ИИ КЗ; withContinue — после неё ждём «нажмите…». Для фраз-заданий (ждём действие) — false.
async function tutorialSay(text, withContinue = true) {
    await aiSay(text);
    if (withContinue) await tutorialWaitContinue();
}

function showInputLine() {
    inputArea.style.display = 'flex';
    commandInput.focus();
}

// Выбор в обучении: пока играет gate (реплики ИИ), все варианты заблокированы;
// после него открывается только разрешённый. delayMs — «усталость» перед выбором.
function tutorialChoiceInput(prompt, options, allowedIdx, gateFn, delayMs = 0) {
    print('', 'color-yellow');
    print(`${prompt}`, 'color-yellow');

    const container = document.createElement('div');
    container.className = 'choice-buttons';
    const buttons = options.map((opt, i) => {
        const btn = document.createElement('button');
        btn.className = 'choice-btn';
        btn.textContent = `[${i + 1}] ${opt}`;
        btn.disabled = true;
        btn.style.opacity = '0.4';
        btn.style.pointerEvents = 'none';
        container.appendChild(btn);
        return btn;
    });
    output.appendChild(container);
    output.scrollTop = output.scrollHeight;

    return (async () => {
        if (gateFn) await gateFn();   // реплики ИИ, пока выбор закрыт

        const btn = buttons[allowedIdx];
        const unlock = () => {
            btn.disabled = false;
            btn.style.opacity = '';
            btn.style.pointerEvents = '';
        };
        if (delayMs > 0) bgTimeout(unlock, delayMs);
        else unlock();

        await new Promise(resolve => {
            function cleanup() {
                window.removeEventListener('keydown', onKey);
                document.querySelectorAll('.choice-btn').forEach(b => {
                    b.disabled = true;
                    b.style.opacity = '0.5';
                    b.style.pointerEvents = 'none';
                });
            }
            function onKey(e) {
                if (e.ctrlKey || e.altKey || e.metaKey) return;
                const n = parseInt(e.key, 10);
                if (isNaN(n) || n - 1 !== allowedIdx || btn.disabled) return;
                e.preventDefault();
                cleanup();
                btn.style.opacity = '';
                btn.style.background = 'rgba(99, 230, 182, 0.4)';
                resolve(allowedIdx);
            }
            btn.onclick = () => {
                if (btn.disabled) return;
                cleanup();
                resolve(allowedIdx);
            };
            window.addEventListener('keydown', onKey);
        });

        return allowedIdx;
    })();
}

// Старт обучения сразу после рождения аватара
async function startTutorial() {
    tut = { exploreN: 0, allowed: new Set() };
    gameState.tutorial_active = true;
    inputHint.textContent = 'Следуйте подсказкам ИИ Корабля Земля';
    inputArea.style.display = 'none';

    // Тихое автосохранение: при выходе во время обучения оно начнётся с начала
    try { saveGame(true); } catch (e) {}

    for (const t of TUTORIAL_TEXT.intro) await tutorialSay(t, true);
    await tutorialSay(TUTORIAL_TEXT.startExplore, false);
    print('');

    tut.allowed.add('explore');
    showInputLine();
}

// Загрузка из сохранения, сделанного в начале обучения: игрок снова оказывается в начале обучения
function resetAvatarToBirth() {
    gameState.age = 0;
    gameState.stats = Object.assign({}, gameState.start_stats);
    gameState.history = [];
    gameState.partyMoments = [];
    fatigueReset();
    gameState.fatigueHints = { a: false, b: false };
}

function endTutorial() {
    gameState.tutorial_active = false;
    tut = null;
    inputHint.textContent = 'Введите help и узнаете команды';
}
// Органичное завершение обучения после первого сна
async function finishTutorial() {
    if (!gameState.tutorial_active) return;

    for (const line of TUTORIAL_TEXT.completion) {
        await tutorialSay(line, true);
    }

    // Снимаем учебные ограничения после последней реплики
    endTutorial();
}
// Белый список команд: false — команда пока закрыта, ИИ КЗ объясняет почему
async function tutorialGate(cmd) {
    if (!gameState.tutorial_active) return true;

    if (!tut) {
        tut = { exploreN: 0, allowed: new Set(['explore']) };
    }

    // Работа становится доступна только с 16 лет
    if (cmd === 'work' && gameState.age >= 16) {
        tut.allowed.add('work');
    }

    if (tut.allowed.has(cmd)) return true;

    await aiSay(TUTORIAL_TEXT.blocked);
    return false;
}

// Начало explore в обучении: какое событие показать, какой вариант разрешён, что говорить пока выбор закрыт
function tutorialBeginExplore() {
    if (!tut) tut = { exploreN: 0, allowed: new Set(['explore']) };
    tut.exploreN++;
    const n = tut.exploreN;
    const res = { event: null, allowed: null, gate: null };

    if (n <= 3) {
        res.event = TUTORIAL_EVENTS[n - 1];
        res.allowed = [n - 1];   // 1-е изучение — вариант 1, 2-е — вариант 2, 3-е — вариант 3
    }
    if (n === 1) {
        res.gate = async () => {
            for (const t of TUTORIAL_TEXT.firstExplore) await tutorialSay(t, true);
            await tutorialSay(TUTORIAL_TEXT.pickPositive, false);
        };
    }
    return res;
}

// После выбора в explore (эффекты и HUD уже выведены)
async function tutorialAfterExplore() {
    if (!tut) return;
    const T = TUTORIAL_TEXT;
    const h = getFatigueHints();
    const n = tut.exploreN;

    if (n === 1) {
        await tutorialSay(T.afterPositive, true);
        await tutorialSay(T.pickNeutral, false);
    } else if (n === 2) {
        await tutorialSay(T.afterNeutral, true);
        await tutorialSay(T.pickNegative, false);
    } else if (n === 3) {
        await tutorialSay(T.afterNegative, true);
        await tutorialSay(T.intuition, true);
        await tutorialSay(FATIGUE_TEXT.a, true);
        h.a = true;
    } else if (n === 5) {
        // сколько осталось до 16 (округляем), со склонением год/года/лет
        const left = Math.max(0, Math.round(16 - gameState.age));
        await tutorialSay(T.work.replace('{N}', formatAge(left)), true);
    } else if (n === 6) {
        await tutorialSay(FATIGUE_TEXT.b, true);
        h.b = true;
        await tutorialSay(FATIGUE_TEXT.sleep, false);   // здесь открывается sleep
        tut.allowed.add('sleep');
    }
    print('');
}
