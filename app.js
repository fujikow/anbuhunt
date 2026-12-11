(function () {
    const configNode = document.getElementById("hunt-config");
    const config = JSON.parse(configNode.textContent);

    const atributos = [
        { id: "damage", label: "Damage", multiplier: 120, cap: 65000 },
        { id: "defense", label: "Defense", multiplier: 150, cap: 65000 },
        { id: "hp", label: "HP", multiplier: 600, cap: 65000 },
        { id: "mana", label: "Mana", multiplier: 600, cap: 65000 },
        { id: "wizardry", label: "Wizardry", multiplier: 200, cap: 65000 },
        { id: "recovery", label: "Recovery", multiplier: 0.3, cap: null },
        { id: "critical", label: "Critical", multiplier: 0.6, cap: null },
        { id: "excellent", label: "Excellent", multiplier: 0.6, cap: null }
    ];

    const quests = config.quests;
    const questValues = config.values;
    const attributesGrid = document.querySelector(".attributes");
    const questBody = document.getElementById("quest-body");
    const segments = document.querySelector(".segments");
    const nivelInput = document.getElementById("nivel");
    const totalDisplay = document.getElementById("porcentagem-total");
    const budget = document.querySelector(".budget");
    const budgetHint = document.getElementById("budget-hint");
    const meter = document.querySelector(".meter");
    const meterFill = document.getElementById("meter-fill");
    const copyButton = document.getElementById("copy-build");

    let selectedQuest = quests[0].id;
    let customOrigin = "";
    let copyTimer = 0;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function fmt(n) {
        return n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    }

    function formatInputNumber(n) {
        return String(Math.round(n * 100) / 100);
    }

    function parseLocaleNumber(raw) {
        if (typeof raw !== "string") return NaN;
        const trimmed = raw.trim().replace(/\s/g, "");
        if (!trimmed) return NaN;
        if (trimmed.includes(",") && trimmed.includes(".")) {
            return Number(trimmed.replace(/\./g, "").replace(",", "."));
        }
        if (trimmed.includes(",")) return Number(trimmed.replace(",", "."));
        return Number(trimmed);
    }

    function liveNumber(raw) {
        const text = String(raw).trim();
        if (text === "" || text === "-" || text === "," || text === "." || text === "-,") return 0;
        const n = parseLocaleNumber(text);
        return Number.isFinite(n) ? n : 0;
    }

    function readPercent(input) {
        return Math.min(100, Math.max(0, liveNumber(input.value)));
    }

    function blockWheel(input) {
        input.addEventListener("wheel", function (event) {
            if (document.activeElement === input) event.preventDefault();
        }, { passive: false });
    }

    function commitNumber(input, max) {
        let n = Math.max(0, liveNumber(input.value));
        if (max != null) n = Math.min(max, n);
        input.value = formatInputNumber(n);
    }

    function currentQuestId() {
        return selectedQuest;
    }

    function bonusMap() {
        if (currentQuestId() !== "custom") return questValues[currentQuestId()];
        const map = { ...questValues.custom };
        document.querySelectorAll("[data-quest-field]").forEach(function (input) {
            map[input.dataset.questField] = Math.max(0, liveNumber(input.value));
        });
        questValues.custom = map;
        return map;
    }

    function splitTo100(weights) {
        const sum = weights.reduce(function (total, value) { return total + value; }, 0);
        const exact = weights.map(function (value) {
            return sum === 0 ? 100 / weights.length : (value / sum) * 100;
        });
        const rounded = exact.map(function (value) { return Math.round(value * 100) / 100; });
        let drift = Math.round((100 - rounded.reduce(function (total, value) { return total + value; }, 0)) * 100) / 100;
        if (drift !== 0) {
            let index = 0;
            rounded.forEach(function (value, i) {
                if (value > rounded[index]) index = i;
            });
            rounded[index] = Math.round((rounded[index] + drift) * 100) / 100;
        }
        return rounded;
    }

    function percentInputs() {
        return Array.from(document.querySelectorAll("[data-percent]"));
    }

    function setPercents(values) {
        percentInputs().forEach(function (input, index) {
            input.value = formatInputNumber(values[index]);
        });
        calcular();
    }

    function rawFullPercent(nivel, atributo, quest) {
        return ((atributo.cap - quest) / atributo.multiplier / nivel) * 100;
    }

    function percentToReachCap(nivel, atributo, quest) {
        const need = atributo.cap - quest;
        if (need <= 0) return 0;
        const exact = (need / atributo.multiplier / nivel) * 100;
        if (exact > 100) return 100;
        return Math.min(100, Math.ceil(exact * 100 - 1e-9) / 100);
    }

    function renderFullLine(atributo, nivel, quest, current) {
        const line = el("div", "full-line");
        if (quest >= atributo.cap) {
            line.appendChild(el("span", null, "A quest já cobre o teto."));
            if (current > 0) line.appendChild(fillButton(atributo.id, 0, "Zerar este"));
            return line;
        }
        if (nivel <= 0) {
            line.appendChild(el("span", null, "Defina o nível para ver a % do full."));
            return line;
        }

        const raw = rawFullPercent(nivel, atributo, quest);
        const target = percentToReachCap(nivel, atributo, quest);
        const onTarget = Math.abs(current - target) < 0.001;

        if (raw > 100) {
            line.appendChild(el("span", null, onTarget
                ? "No máximo, e o full pede " + fmt(raw) + "%."
                : "O full pede " + fmt(raw) + "%."));
            if (!onTarget) line.appendChild(fillButton(atributo.id, 100, "Usar 100%"));
            return line;
        }

        if (onTarget) {
            line.classList.add("is-ready");
            line.appendChild(el("span", null, "Full neste valor."));
            return line;
        }

        const verb = current > target ? "Reduzir para " : "Subir para ";
        line.appendChild(el("span", null, current > target ? "Passou do teto" : "Para encher o teto"));
        line.appendChild(fillButton(atributo.id, target, verb + fmt(target) + "%", fmt(target) + "%"));
        return line;
    }

    function fillButton(id, value, label, visible) {
        const button = el("button", null, visible || label);
        button.type = "button";
        button.setAttribute("aria-label", label);
        button.addEventListener("click", function () {
            const input = document.querySelector('[data-percent="' + id + '"]');
            input.value = formatInputNumber(value);
            calcular();
        });
        return button;
    }

    function buildAttributes() {
        const starter = formatInputNumber(config.defaultPercent || 0);
        atributos.forEach(function (atributo) {
            const row = el("article", "stat" + (atributo.cap != null ? " has-meta" : ""));
            row.dataset.stat = atributo.id;

            const name = el("div", "stat-name");
            name.appendChild(el("h3", null, atributo.label));
            const subtitle = "× " + fmt(atributo.multiplier) + (atributo.cap == null ? " · sem teto" : "");
            name.appendChild(el("p", null, subtitle));

            const stepper = el("div", "stepper");

            function makeStep(dir, name, glyph) {
                const button = el("button", "step", glyph);
                button.type = "button";
                button.setAttribute("aria-label", name + " " + atributo.label);
                button.title = (dir < 0 ? "Diminui" : "Aumenta") + " 1%. Com Shift, muda 5%.";
                button.addEventListener("click", function (event) {
                    const step = event.shiftKey ? 5 : 1;
                    const input = row.querySelector("[data-percent]");
                    const next = Math.min(100, Math.max(0, readPercent(input) + step * dir));
                    input.value = formatInputNumber(next);
                    calcular();
                });
                return button;
            }

            const field = el("label", "percent-field");
            const input = document.createElement("input");
            input.type = "number";
            input.id = atributo.id + "-perc";
            input.className = "porcentagem";
            input.dataset.percent = atributo.id;
            input.value = starter;
            input.min = "0";
            input.max = "100";
            input.step = "0.01";
            input.inputMode = "decimal";
            input.autocomplete = "off";
            input.spellcheck = false;
            input.setAttribute("aria-label", "Porcentagem de " + atributo.label);
            input.addEventListener("input", calcular);
            input.addEventListener("focus", function () { input.select(); });
            input.addEventListener("blur", function () {
                commitNumber(input, 100);
                calcular();
            });
            blockWheel(input);
            field.appendChild(input);
            field.appendChild(el("span", null, "%"));
            stepper.appendChild(makeStep(-1, "Diminuir", "−"));
            stepper.appendChild(field);
            stepper.appendChild(makeStep(1, "Aumentar", "+"));

            const result = el("div", "stat-result");
            const line = el("div", "result-line");
            const value = el("span", "result-value", "0");
            value.id = atributo.id + "-valor";
            line.appendChild(value);
            if (atributo.cap != null) {
                line.appendChild(el("span", "result-cap", "/ " + fmt(atributo.cap)));
                const badge = el("span", "badge", "FULL");
                badge.hidden = true;
                line.appendChild(badge);
            }
            result.appendChild(line);
            const detail = el("p", "result-detail");
            detail.id = atributo.id + "-detail";
            result.appendChild(detail);

            row.appendChild(name);
            row.appendChild(stepper);
            row.appendChild(result);
            if (atributo.cap != null) {
                const meta = el("div", "stat-meta");
                const bar = el("div", "bar");
                bar.appendChild(el("span"));
                meta.appendChild(bar);
                meta.appendChild(el("div", "full-line"));
                row.appendChild(meta);
            }
            attributesGrid.appendChild(row);
        });
    }

    function buildSegments() {
        quests.forEach(function (quest, index) {
            const button = el("button", null, quest.label);
            button.type = "button";
            button.dataset.quest = quest.id;
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", index === 0 ? "true" : "false");
            button.tabIndex = index === 0 ? 0 : -1;
            button.addEventListener("click", function () {
                selectQuest(quest.id);
                button.focus();
            });
            segments.appendChild(button);
        });

        segments.addEventListener("keydown", function (event) {
            const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
            const back = event.key === "ArrowLeft" || event.key === "ArrowUp";
            if (!forward && !back) return;
            const buttons = Array.from(segments.querySelectorAll("[role='radio']"));
            const current = buttons.findIndex(function (button) {
                return button.getAttribute("aria-checked") === "true";
            });
            const next = buttons[(current + (forward ? 1 : -1) + buttons.length) % buttons.length];
            event.preventDefault();
            selectQuest(next.dataset.quest);
            next.focus();
        });
    }

    function renderQuestBody() {
        questBody.replaceChildren();
        const values = questValues[selectedQuest];
        if (selectedQuest !== "custom") {
            questBody.appendChild(el("p", "note", "Bônus fixo desta quest. Editar abre a opção Personalizada com estes números."));
            const edit = el("button", "edit-preset", "Editar");
            edit.type = "button";
            edit.title = "Copia estes valores para Personalizada, onde você pode alterar.";
            edit.addEventListener("click", function () { editPreset(selectedQuest); });
            questBody.appendChild(edit);
            const present = atributos.filter(function (atributo) { return values[atributo.id]; });
            const absent = atributos.filter(function (atributo) { return !values[atributo.id]; });
            if (!present.length) {
                questBody.appendChild(el("p", "note", "Esta quest não adiciona bônus."));
                return;
            }
            const list = el("ul", "quest-list");
            present.forEach(function (atributo) {
                const item = el("li");
                item.appendChild(el("span", null, atributo.label));
                item.appendChild(el("strong", null, fmt(values[atributo.id])));
                list.appendChild(item);
            });
            questBody.appendChild(list);
            if (absent.length) {
                const quiet = el("p", "note note-dim", "Sem bônus: " + absent.map(function (atributo) { return atributo.label; }).join(", ") + ".");
                questBody.appendChild(quiet);
            }
            return;
        }

        const customNote = customOrigin
            ? "Baseada na quest " + customOrigin + ". Os números abaixo são os padrão e podem ser alterados."
            : "Estes bônus entram na soma. Só valem na opção Personalizada.";
        questBody.appendChild(el("p", "note", customNote));
        const form = el("div", "quest-form");
        atributos.forEach(function (atributo) {
            const label = el("label");
            label.appendChild(document.createTextNode(atributo.label));
            const input = document.createElement("input");
            input.type = "number";
            input.id = "quest-" + atributo.id;
            input.min = "0";
            input.step = "any";
            input.inputMode = "decimal";
            input.autocomplete = "off";
            input.dataset.questField = atributo.id;
            input.value = formatInputNumber(questValues.custom[atributo.id] || 0);
            input.addEventListener("input", calcular);
            input.addEventListener("focus", function () { input.select(); });
            input.addEventListener("blur", function () {
                commitNumber(input);
                calcular();
            });
            blockWheel(input);
            label.appendChild(input);
            form.appendChild(label);
        });
        questBody.appendChild(form);
    }

    function editPreset(id) {
        const source = questValues[id];
        if (!source || id === "custom") return;
        const copy = {};
        atributos.forEach(function (atributo) {
            copy[atributo.id] = source[atributo.id] || 0;
        });
        questValues.custom = copy;
        const quest = quests.find(function (item) { return item.id === id; });
        customOrigin = quest ? quest.label : id;
        selectQuest("custom");
        const first = document.querySelector("[data-quest-field]");
        if (first) first.focus();
    }

    function selectQuest(id) {
        if (!questValues[id]) id = quests[0].id;
        selectedQuest = id;
        segments.querySelectorAll("[role='radio']").forEach(function (button) {
            const on = button.dataset.quest === id;
            button.setAttribute("aria-checked", on ? "true" : "false");
            button.tabIndex = on ? 0 : -1;
        });
        renderQuestBody();
        calcular();
    }

    function detailText(fromLevel, quest, excess) {
        const parts = [];
        if (quest) parts.push(fmt(fromLevel) + " nível + " + fmt(quest) + " quest");
        else parts.push(fmt(fromLevel) + " do nível");
        if (excess > 0) parts.push(fmt(excess) + " acima");
        return parts.join(" · ");
    }

    function calcular() {
        const nivel = Math.max(0, liveNumber(nivelInput.value));
        const inputs = percentInputs();
        let total = 0;
        inputs.forEach(function (input) { total += readPercent(input); });
        const rounded = Math.round(total * 100) / 100;
        totalDisplay.textContent = fmt(rounded);

        budget.classList.remove("is-empty", "is-low", "is-ok", "is-over");
        if (rounded === 0) {
            budget.classList.add("is-empty");
            budgetHint.textContent = "Nada distribuído ainda.";
        } else if (Math.abs(rounded - 100) < 0.001) {
            budget.classList.add("is-ok");
            budgetHint.textContent = "Soma fechada em 100%.";
        } else if (rounded < 100) {
            budget.classList.add("is-low");
            budgetHint.textContent = "Faltam " + fmt(Math.round((100 - rounded) * 100) / 100) + "%.";
        } else {
            budget.classList.add("is-over");
            budgetHint.textContent = fmt(Math.round((rounded - 100) * 100) / 100) + "% acima de 100.";
        }
        meter.setAttribute("aria-valuenow", String(Math.min(100, rounded)));
        meterFill.style.width = Math.min(rounded, 100) + "%";

        const bonus = bonusMap();
        atributos.forEach(function (atributo) {
            const input = document.querySelector('[data-percent="' + atributo.id + '"]');
            const percent = readPercent(input);
            const quest = bonus[atributo.id] || 0;
            const fromLevel = nivel * (percent / 100) * atributo.multiplier;
            const raw = fromLevel + quest;
            const capped = atributo.cap != null && raw >= atributo.cap;
            const shown = capped ? atributo.cap : raw;
            const row = input.closest(".stat");
            row.classList.toggle("is-capped", capped);
            document.getElementById(atributo.id + "-valor").textContent = fmt(shown);
            const excess = capped ? Math.max(0, raw - atributo.cap) : 0;
            document.getElementById(atributo.id + "-detail").textContent = detailText(fromLevel, quest, excess);

            if (atributo.cap == null) return;
            const badge = row.querySelector(".badge");
            badge.hidden = !capped;
            const fill = row.querySelector(".bar span");
            const ratio = atributo.cap > 0 ? Math.max(0, Math.min(100, (raw / atributo.cap) * 100)) : 0;
            fill.style.width = ratio + "%";
            const line = row.querySelector(".full-line");
            line.replaceWith(renderFullLine(atributo, nivel, quest, percent));
        });

        save();
    }

    function save() {
        try {
            const perc = {};
            percentInputs().forEach(function (input) { perc[input.dataset.percent] = input.value; });
            const state = {
                nivel: nivelInput.value,
                quest: selectedQuest,
                perc: perc,
                custom: questValues.custom,
                customOrigin: customOrigin
            };
            localStorage.setItem(config.storageKey, JSON.stringify(state));
        } catch (error) {
            /* armazenamento indisponível */
        }
    }

    function load() {
        try {
            const raw = localStorage.getItem(config.storageKey);
            if (!raw) return false;
            const state = JSON.parse(raw);
            if (state.nivel != null) nivelInput.value = state.nivel;
            if (state.custom && typeof state.custom === "object") {
                questValues.custom = { ...questValues.custom, ...state.custom };
            }
            if (typeof state.customOrigin === "string") customOrigin = state.customOrigin;
            if (state.perc && typeof state.perc === "object") {
                Object.entries(state.perc).forEach(function (entry) {
                    const input = document.querySelector('[data-percent="' + entry[0] + '"]');
                    if (input && entry[1] != null) input.value = entry[1];
                });
            }
            selectQuest(state.quest || quests[0].id);
            return true;
        } catch (error) {
            return false;
        }
    }

    function summary() {
        const bonus = bonusMap();
        const quest = quests.find(function (item) { return item.id === selectedQuest; });
        const lines = [
            "Calculadora de Hunt da ANBU",
            "Nível: " + (nivelInput.value || "0"),
            "Quest: " + (quest ? quest.label : selectedQuest),
            "Distribuição: " + totalDisplay.textContent + "%",
            ""
        ];
        atributos.forEach(function (atributo) {
            const input = document.querySelector('[data-percent="' + atributo.id + '"]');
            const value = document.getElementById(atributo.id + "-valor").textContent;
            const full = atributo.cap != null && input.closest(".stat").classList.contains("is-capped") ? " · FULL" : "";
            lines.push(atributo.label + ": " + fmt(readPercent(input)) + "% → " + value + full);
        });
        return lines.join("\n");
    }

    function flashCopy(ok) {
        window.clearTimeout(copyTimer);
        copyButton.textContent = ok ? "Copiado" : "Não foi possível copiar";
        copyButton.classList.toggle("is-done", ok);
        copyTimer = window.setTimeout(function () {
            copyButton.textContent = "Copiar build";
            copyButton.classList.remove("is-done");
        }, 1600);
    }

    document.getElementById("equalize").addEventListener("click", function () {
        setPercents(splitTo100(atributos.map(function () { return 1; })));
    });

    document.getElementById("scale").addEventListener("click", function () {
        setPercents(splitTo100(percentInputs().map(readPercent)));
    });

    document.getElementById("zero").addEventListener("click", function () {
        setPercents(atributos.map(function () { return 0; }));
    });

    copyButton.addEventListener("click", async function () {
        const text = summary();
        try {
            await navigator.clipboard.writeText(text);
            flashCopy(true);
        } catch (error) {
            const area = document.createElement("textarea");
            area.value = text;
            document.body.appendChild(area);
            area.select();
            let ok = false;
            try { ok = document.execCommand("copy"); } catch (copyError) { ok = false; }
            area.remove();
            flashCopy(ok);
        }
    });

    nivelInput.addEventListener("input", calcular);
    nivelInput.addEventListener("focus", function () { nivelInput.select(); });
    nivelInput.addEventListener("blur", function () {
        commitNumber(nivelInput);
        calcular();
    });
    blockWheel(nivelInput);

    nivelInput.value = formatInputNumber(config.defaultLevel || 0);
    buildAttributes();
    buildSegments();
    if (!load()) selectQuest(quests[0].id);
})();
