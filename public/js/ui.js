/* =========================================================
   QuizMaster UI helpers
   - UI.esc()       escape text before putting it in innerHTML
   - UI.sanitize()  clean rich-text HTML (notes) with DOMPurify
   - UI.toast()     small notifications
   - UI.confirm / UI.prompt / UI.choose / UI.alert
                    themed replacements for window.confirm/prompt/alert
   ========================================================= */
const UI = (() => {
    const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    function esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);
    }

    function sanitize(html) {
        const input = String(html ?? '');
        if (window.DOMPurify) {
            return window.DOMPurify.sanitize(input, { USE_PROFILES: { html: true } });
        }
        // DOMPurify failed to load: fall back to plain text so nothing can execute
        return esc(input.replace(/<[^>]*>/g, ' '));
    }

    /* ---------- Toast ---------- */
    // action (optional): { label, onClick } shows a next-step button inside the toast
    const TOAST_ICONS = { success: '✓', info: 'ℹ', warning: '!', error: '✕' };

    function toast(message, type = 'success', action = null) {
        let host = document.getElementById('toastHost');
        if (!host) {
            host = document.createElement('div');
            host.id = 'toastHost';
            host.className = 'toast-host';
            host.setAttribute('aria-live', 'polite');
            document.body.appendChild(host);
        }
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.setAttribute('role', type === 'error' ? 'alert' : 'status');

        const icon = document.createElement('span');
        icon.className = 'toast-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = TOAST_ICONS[type] || TOAST_ICONS.info;
        const text = document.createElement('span');
        text.className = 'toast-text';
        text.textContent = message;
        el.append(icon, text);

        const dismiss = () => { el.classList.add('toast-out'); setTimeout(() => el.remove(), 300); };
        if (action && action.label) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'toast-action';
            btn.textContent = action.label;
            btn.addEventListener('click', () => { dismiss(); if (action.onClick) action.onClick(); });
            el.appendChild(btn);
        }
        host.appendChild(el);
        const life = type === 'error' || action ? 7000 : Math.min(7000, 3200 + message.length * 28);
        setTimeout(dismiss, life);
    }

    /* ---------- Loading overlay ---------- */
    function showLoading(message = 'Loading...') {
        hideLoading();
        const el = document.createElement('div');
        el.className = 'loading-overlay';
        el.id = 'loadingOverlay';
        el.setAttribute('role', 'alert');
        el.setAttribute('aria-busy', 'true');
        el.innerHTML = `<div class="loading-content"><div class="loading-spinner"></div><div>${esc(message)}</div></div>`;
        document.body.appendChild(el);
    }

    function hideLoading() {
        const el = document.getElementById('loadingOverlay');
        if (el) el.remove();
    }

    /* ---------- Dialog engine ---------- */
    let openCount = 0;

    function openDialog(build) {
        return new Promise((resolve) => {
            const previouslyFocused = document.activeElement;
            const overlay = document.createElement('div');
            overlay.className = 'qm-dialog-overlay';

            const box = document.createElement('div');
            box.className = 'qm-dialog';
            box.setAttribute('role', 'dialog');
            box.setAttribute('aria-modal', 'true');
            overlay.appendChild(box);

            let finished = false;
            const close = (result) => {
                if (finished) return;
                finished = true;
                overlay.classList.add('closing');
                document.removeEventListener('keydown', onKey, true);
                setTimeout(() => {
                    overlay.remove();
                    openCount = Math.max(0, openCount - 1);
                    if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
                }, 120);
                resolve(result);
            };

            const api = build(box, close);

            function onKey(e) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    close(api.onCancel());
                } else if (e.key === 'Tab') {
                    const f = box.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
                    if (!f.length) return;
                    const first = f[0];
                    const last = f[f.length - 1];
                    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
                }
            }

            overlay.addEventListener('mousedown', (e) => {
                if (e.target === overlay) close(api.onCancel());
            });
            document.addEventListener('keydown', onKey, true);
            document.body.appendChild(overlay);
            openCount++;
            requestAnimationFrame(() => (api.focusEl || box.querySelector('button')).focus());
        });
    }

    function header(icon, title, id) {
        return `<div class="qm-dialog-head">
            ${icon ? `<span class="qm-dialog-icon" aria-hidden="true">${esc(icon)}</span>` : ''}
            <h2 id="${id}">${esc(title)}</h2>
        </div>`;
    }

    function confirm(opts = {}) {
        const {
            title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel',
            danger = false, icon = danger ? '⚠️' : '❓'
        } = opts;
        return openDialog((box, close) => {
            const id = 'dlg' + Date.now();
            box.setAttribute('aria-labelledby', id);
            box.innerHTML = `${header(icon, title, id)}
                ${message ? `<p class="qm-dialog-msg">${esc(message).replace(/\n/g, '<br>')}</p>` : ''}
                <div class="qm-dialog-actions">
                    <button type="button" class="btn btn-secondary" data-act="cancel">${esc(cancelText)}</button>
                    <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(confirmText)}</button>
                </div>`;
            box.querySelector('[data-act="cancel"]').onclick = () => close(false);
            const ok = box.querySelector('[data-act="ok"]');
            ok.onclick = () => close(true);
            // For destructive actions focus Cancel first so Enter can't delete by accident
            return { onCancel: () => false, focusEl: danger ? box.querySelector('[data-act="cancel"]') : ok };
        });
    }

    function alert(opts = {}) {
        const { title = 'Notice', message = '', okText = 'OK', icon = 'ℹ️' } = opts;
        return openDialog((box, close) => {
            const id = 'dlg' + Date.now();
            box.setAttribute('aria-labelledby', id);
            box.innerHTML = `${header(icon, title, id)}
                ${message ? `<p class="qm-dialog-msg">${esc(message).replace(/\n/g, '<br>')}</p>` : ''}
                <div class="qm-dialog-actions"><button type="button" class="btn btn-primary" data-act="ok">${esc(okText)}</button></div>`;
            const ok = box.querySelector('[data-act="ok"]');
            ok.onclick = () => close(true);
            return { onCancel: () => true, focusEl: ok };
        });
    }

    function prompt(opts = {}) {
        const {
            title = 'Enter a value', message = '', label = '', placeholder = '', value = '',
            type = 'text', confirmText = 'OK', cancelText = 'Cancel', icon = '✏️', validate = null,
            inputMode = '', min = null, max = null, danger = false
        } = opts;
        return openDialog((box, close) => {
            const id = 'dlg' + Date.now();
            box.setAttribute('aria-labelledby', id);
            box.innerHTML = `${header(icon, title, id)}
                ${message ? `<p class="qm-dialog-msg">${esc(message).replace(/\n/g, '<br>')}</p>` : ''}
                <div class="input-group" style="margin-bottom:6px;">
                    ${label ? `<label for="${id}-input">${esc(label)}</label>` : ''}
                    <input id="${id}-input" type="${esc(type)}" placeholder="${esc(placeholder)}" value="${esc(value)}"
                        ${inputMode ? `inputmode="${esc(inputMode)}"` : ''} ${min !== null ? `min="${min}"` : ''} ${max !== null ? `max="${max}"` : ''}
                        autocomplete="${type === 'password' ? 'current-password' : 'off'}">
                    <small class="qm-dialog-error" role="alert"></small>
                </div>
                <div class="qm-dialog-actions">
                    <button type="button" class="btn btn-secondary" data-act="cancel">${esc(cancelText)}</button>
                    <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(confirmText)}</button>
                </div>`;
            const input = box.querySelector('input');
            const err = box.querySelector('.qm-dialog-error');
            const submit = () => {
                const v = input.value;
                const problem = validate ? validate(v) : null;
                if (problem) { err.textContent = problem; input.classList.add('invalid'); input.focus(); return; }
                close(v);
            };
            box.querySelector('[data-act="cancel"]').onclick = () => close(null);
            box.querySelector('[data-act="ok"]').onclick = submit;
            input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
            input.addEventListener('input', () => { err.textContent = ''; input.classList.remove('invalid'); });
            return { onCancel: () => null, focusEl: input };
        });
    }

    // Pick one of several options (e.g. export format). Resolves with option.value or null.
    function choose(opts = {}) {
        const { title = 'Choose an option', message = '', options = [], cancelText = 'Cancel', icon = '📂' } = opts;
        return openDialog((box, close) => {
            const id = 'dlg' + Date.now();
            box.setAttribute('aria-labelledby', id);
            box.innerHTML = `${header(icon, title, id)}
                ${message ? `<p class="qm-dialog-msg">${esc(message)}</p>` : ''}
                <div class="qm-dialog-choices">
                    ${options.map((o, i) => `<button type="button" class="qm-dialog-choice" data-i="${i}">
                        <span class="qm-dialog-choice-icon" aria-hidden="true">${esc(o.icon || '')}</span>
                        <span><strong>${esc(o.label)}</strong>${o.description ? `<small>${esc(o.description)}</small>` : ''}</span>
                    </button>`).join('')}
                </div>
                <div class="qm-dialog-actions"><button type="button" class="btn btn-secondary" data-act="cancel">${esc(cancelText)}</button></div>`;
            box.querySelectorAll('.qm-dialog-choice').forEach((b) => {
                b.onclick = () => close(options[Number(b.dataset.i)].value);
            });
            box.querySelector('[data-act="cancel"]').onclick = () => close(null);
            return { onCancel: () => null, focusEl: box.querySelector('.qm-dialog-choice') };
        });
    }

    return { esc, sanitize, toast, showLoading, hideLoading, confirm, alert, prompt, choose };
})();
