// Landing page behaviour: live sample quiz, scroll reveal, service worker.
(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* ---------- live sample quiz ---------- */
    const QUESTIONS = [
        { q: 'Which layer of the OSI model is responsible for routing packets?', o: ['Data Link layer', 'Transport layer', 'Network layer', 'Session layer'], right: 2, wrong: 1 },
        { q: 'Which protocol assigns IP addresses automatically?', o: ['DNS', 'DHCP', 'FTP', 'SMTP'], right: 1, wrong: 0 },
        { q: 'How many bits are in an IPv4 address?', o: ['16', '24', '32', '64'], right: 2, wrong: 3 }
    ];
    const el = (id) => document.getElementById(id);
    const sample = el('sample');

    if (sample) {
        const letters = ['A', 'B', 'C', 'D'];
        let index = 0;
        let seconds = 12 * 60 + 45;

        const render = () => {
            const item = QUESTIONS[index];
            el('sampleQ').textContent = item.q;
            el('sampleCount').textContent = `Question ${index + 1} of ${QUESTIONS.length}`;
            const list = el('sampleOptions');
            list.innerHTML = '';
            item.o.forEach((text, i) => {
                const li = document.createElement('li');
                li.textContent = `${letters[i]}. ${text}`;
                list.appendChild(li);
            });
            el('sampleBar').style.width = `${((index + 1) / QUESTIONS.length) * 100}%`;
        };

        const reveal = () => {
            const item = QUESTIONS[index];
            const items = el('sampleOptions').children;
            items[item.wrong].classList.add('is-wrong');
            setTimeout(() => items[item.right].classList.add('is-right'), 700);
        };

        const showTimer = () => {
            const m = String(Math.floor(seconds / 60)).padStart(2, '0');
            const s = String(seconds % 60).padStart(2, '0');
            el('sampleTimer').textContent = `⏱️ ${m}:${s}`;
        };

        render();
        if (reduce) {
            reveal();
        } else {
            setTimeout(reveal, 1400);
            setInterval(() => { seconds = seconds > 0 ? seconds - 1 : 12 * 60 + 45; showTimer(); }, 1000);
            setInterval(() => {
                sample.classList.add('swap');
                setTimeout(() => {
                    index = (index + 1) % QUESTIONS.length;
                    render();
                    sample.classList.remove('swap');
                    setTimeout(reveal, 1400);
                }, 400);
            }, 5200);
        }
    }

    /* ---------- scroll reveal ---------- */
    const targets = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window) || reduce) {
        targets.forEach((t) => t.classList.add('in'));
    } else {
        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) { entry.target.classList.add('in'); io.unobserve(entry.target); }
            });
        }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
        targets.forEach((t) => io.observe(t));
    }

    /* ---------- PWA ---------- */
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker not registered:', err));
        });
    }
})();
