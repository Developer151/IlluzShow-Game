// ОБУЧЕНИЕ (первая партия)
// ИИ КЗ ведёт нового игрока по основам: фразы с «нажмите на экран или на пробел…»,
// белый список команд, обучающие события для первых трёх explore. Тексты и события — в data.js.
// Классический скрипт: функции общие для всей игры.
//
// Состояние: gameState.tutorial_active (в сохранении) и tut (только в памяти). Шаг обучения НЕ сохраняется:
// если игрок вышел посреди обучения, при следующем открытии оно начинается с начала.

let tut = null;   // { exploreN, allowed:Set<команда>, keepInstruction }

// Закреплённое сообщение ИИ КЗ: последняя фраза-ЗАДАНИЕ («введите explore…», «выберите 2 вариант»).
// Пока игрок её не выполнил, окно ИИ остаётся над строкой ввода, а не пропадает.
let tutInstruction = '';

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
        const box = document.getElementById('tutorial-dialog-box');
        const continuePrompt = document.getElementById('tutorial-dialog-continue');
        const inputLine = document.getElementById('input-line');
        
        if (!box || !continuePrompt) {
            resolve(); // Если элементов нет, пропускаем
            return;
        }
        if (inputArea) inputArea.style.display = 'flex';
        if (inputLine) inputLine.style.display = 'none';

        box.style.display = 'block';
        continuePrompt.style.display = 'block';

        const armedAt = performance.now() + 250;
        function done(e) {
            if (performance.now() < armedAt) return;
            if (e.type === 'keydown') {
                if (!(e.code === 'Space' || e.key === ' ' || e.key === 'Enter')) return;
                e.preventDefault();
            }
            window.removeEventListener('keydown', done);
            window.removeEventListener('mousedown', done);
            window.removeEventListener('touchstart', done);
            
            continuePrompt.style.display = 'none';
            resolve();
        }
        window.addEventListener('keydown', done);
        window.addEventListener('mousedown', done);
        window.addEventListener('touchstart', done, { passive: true });
    });
}

// Реплика ИИ КЗ; withContinue — после неё ждём «нажмите…». Для фраз-заданий (ждём действие) — false)

// Строка ввода + закреплённое задание ИИ над ней (если оно ещё не выполнено)
function showInputLine() {
    if (inputArea) inputArea.style.display = 'flex';
    const inputLine = document.getElementById('input-line');
    if (inputLine) inputLine.style.display = 'flex';

    const box = document.getElementById('tutorial-dialog-box');
    const textEl = document.getElementById('tutorial-dialog-text');
    const contEl = document.getElementById('tutorial-dialog-continue');
    const errorEl = document.getElementById('tutorial-error-text');
    const errorShown = errorEl && errorEl.style.display !== 'none';
    if (contEl) contEl.style.display = 'none';

    if (inputLine) {
        inputLine.style.display = 'flex';
        // Если ошибка не отображается, убираем класс вспышки
        if (!errorShown) {
            inputLine.classList.remove('error-flash');
        }
    }
    if (box) {
        // Если есть активное задание и это не ошибка — показываем
        if (gameState.tutorial_active && tutInstruction && !errorShown) {
            box.style.display = 'block';
            if (textEl) textEl.textContent = tutInstruction;
        } else {
            // Иначе СКРЫВАЕМ окно полностью
            box.style.display = 'none';
        }
    }
    commandInput.focus();
}

// Только закреплённое задание, без строки ввода (на время выбора варианта кнопками)
function tutorialShowInstruction() {
    if (inputArea) inputArea.style.display = 'flex';
    const inputLine = document.getElementById('input-line');
    if (inputLine) inputLine.style.display = 'none';
    const box = document.getElementById('tutorial-dialog-box');
    const textEl = document.getElementById('tutorial-dialog-text');
    if (box && textEl && tutInstruction) {
        box.style.display = 'block';
        textEl.textContent = tutInstruction;
    }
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
    tut = { exploreN: 0, allowed: new Set(), keepInstruction: false };
    tutInstruction = '';
    gameState.tutorial_active = true;
    inputHint.textContent = 'Следуйте подсказкам ИИ Корабля Земля';
    
    // Убрали принудительное скрытие inputArea, теперь этим управляет tutorialSay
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
    tutInstruction = '';
    inputHint.textContent = 'Введите help и узнаете команды';
    
    const box = document.getElementById('tutorial-dialog-box');
    if (box) box.style.display = 'none'; 
    
    if (inputArea) inputArea.style.display = 'flex';
    const inputLine = document.getElementById('input-line');
    if (inputLine) inputLine.style.display = 'flex';
    
    try { saveGame(true); } catch (e) {}
}
// Органичное завершение обучения после первого сна
async function finishTutorial() {
    if (!gameState.tutorial_active) return;

    for (const line of TUTORIAL_TEXT.completion) {
        await tutorialSay(line, true);
    }
    // Снимаем учебные ограничения после последней реплики
    endTutorial();

    await checkAgeMilestones();

    if (gameState.age >= 16 && !gameState.workUnlockedNotificationShown) {
        gameState.workUnlockedNotificationShown = true;
        gameState.workHighlightActive = true;
        gameState.workHighlightUses = 0;
        
        header(' НОВАЯ ФУНКЦИЯ ');
        await aiSay(TUTORIAL_TEXT.age16);
        print('');
    }
}

let tutorialErrorTimeout = null;

let tutorialErrorBusy = false;   // пока ИИ печатает объяснение, повторные нажатия не перезапускают печать

async function showTutorialError(text) {
    commandInput.value = '';
    const inputLine = document.getElementById('input-line');
    const box = document.getElementById('tutorial-dialog-box');
    const textEl = document.getElementById('tutorial-dialog-text');
    const errorEl = document.getElementById('tutorial-error-text');

    if (inputArea) inputArea.style.display = 'flex';
    if (inputLine) {
        inputLine.style.display = 'flex'; // Показываем строку ввода
        inputLine.classList.remove('error-flash');
        void inputLine.offsetWidth; 
        inputLine.classList.add('error-flash');
    }

    if (box && errorEl && !tutorialErrorBusy) {
        tutorialErrorBusy = true;
        box.style.display = 'block';
        if (textEl) textEl.textContent = ""; // Очищаем основной текст
        errorEl.textContent = '';
        errorEl.style.display = 'block';

        if (tutorialErrorTimeout) { bgClear(tutorialErrorTimeout); tutorialErrorTimeout = null; }
        // ИИ печатает объяснение посимвольно; не ждём окончания, чтобы не блокировать ввод
        aiSay(text, 20, errorEl).then(() => {
            tutorialErrorTimeout = bgTimeout(() => {   // 5 секунд на прочтение
                errorEl.style.display = 'none';
                tutorialErrorTimeout = null;
                tutorialErrorBusy = false;
                if (gameState.tutorial_active) showInputLine();   // вернуть закреплённое задание
            }, 5000);
        });
    }
}

async function tutorialGate(cmd) {
    if (!gameState.tutorial_active) return true;
    if (!tut) tut = { exploreN: 0, allowed: new Set(['explore']) };

    // 1. Проверка work (если меньше 16 лет)
    if (cmd === 'work' && gameState.age < 16) {
        const left = Math.max(0, Math.round(16 - gameState.age));
        // Берем текст из data.js, подставляя остаток лет
        let errorText = TUTORIAL_TEXT.work.replace('{N}', formatAge(left));
        // Добавляем уточнение, что команда пока недоступна
        errorText = `В этом мире, чтобы выжить, необходимо работать, до этого времени вам надо прожить ещё ${formatAge(left)}, изучайте мир дальше, чтобы повысить свой возраст`;
        
        await showTutorialError(errorText);
        return false;
    }

    // 2. Если work доступен (16+), пропускаем
    if (cmd === 'work' && gameState.age >= 16) {
        tut.allowed.add('work');
        return true;
    }

    // 3. Если команда разрешена в туториале
    if (tut.allowed.has(cmd)) {
        // игрок выполнил задание про сон — закреплённое напоминание снимаем
        if (cmd === 'sleep') { tutInstruction = ''; tut.keepInstruction = false; }
        return true;
    }

    // 4. Любая другая заблокированная команда
    await showTutorialError(TUTORIAL_TEXT.blocked);
    return false;
}

// Начало explore в обучении: какое событие показать, какой вариант разрешён, что говорить пока выбор закрыт
function tutorialBeginExplore() {
    if (!tut) tut = { exploreN: 0, allowed: new Set(['explore']) };
    tut.exploreN++;
    const n = tut.exploreN;
    const res = { event: null, allowed: null, gate: null };

    // Задание «выберите N вариант» остаётся на экране на время выбора; дальше — пока не выполнено
    if (n === 2 || n === 3) tutorialShowInstruction();
    else if (!tut.keepInstruction) tutInstruction = '';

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
        tut.keepInstruction = true;                     // задание про sleep висит, пока игрок не заснёт
    }
    print('');
    if (gameState.tutorial_active) {
        showInputLine();
    }
}

async function tutorialSay(text, withContinue = true) {
    const box = document.getElementById('tutorial-dialog-box');
    const textEl = document.getElementById('tutorial-dialog-text');
    const errorEl = document.getElementById('tutorial-error-text');
    const inputLine = document.getElementById('input-line');

    tutInstruction = '';   // новая фраза заменяет предыдущее задание
    
    if (inputArea) inputArea.style.display = 'flex'; 
    if (inputLine) inputLine.style.display = 'none'; // Прячем строку ввода во время речи ИИ

    if (box && textEl) {
        box.style.display = 'block';
        if (errorEl) errorEl.style.display = 'none'; 
        
        // ВЫЗЫВАЕМ СТАРУЮ ДОБРУЮ aiSay, ПЕРЕДАВАЯ ЕЙ НАШ ЭЛЕМЕНТ
        await aiSay(text, 20, textEl); 
        
        output.scrollTop = output.scrollHeight;
        if (!withContinue) { 
            tutInstruction = text; 
        }  // фраза-задание: останется закреплённой над строкой ввода
    }

    if (withContinue) {
        await tutorialWaitContinue();
        // После ожидания клика окно скрывается, чтобы не перекрывать ввод
        if (box && !tutInstruction) box.style.display = 'none'; 
    }
}