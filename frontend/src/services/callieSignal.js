/**
 * CallieSignal - Behavioral Awareness Library
 * Track user behavior, detect patterns, and trigger actions.
 * 
 * @example
 * import CallieSignal from './callieSignal.js';
 * 
 * CallieSignal.init({ endpoint: '/api/callie/signal', debug: true });
 * CallieSignal.enableAutoTracking();
 * CallieSignal.when('page_view', 3, 'returning_visitor');
 * CallieSignal.on('returning_visitor', (data) => console.log('Welcome back!'));
 */

const CallieSignal = {
    // Configuration
    config: {
        endpoint: '/api/callie/signal',
        debug: false,
        storageType: 'session', // 'session' or 'local'
        batchSize: 10,
        flushInterval: 5000, // ms
        userId: null,
    },

    // State
    initialized: false,
    sessionId: null,
    eventCounts: {},
    rules: [],
    listeners: {},
    queue: [],
    flushTimer: null,

    /**
     * Initialize CallieSignal
     * @param {Object} options - Configuration options
     */
    init(options = {}) {
        this.config = { ...this.config, ...options };
        this.sessionId = this._getOrCreateSessionId();
        this.eventCounts = this._loadEventCounts();
        this.initialized = true;

        // Start flush timer
        this._startFlushTimer();

        // Flush on page unload
        window.addEventListener('beforeunload', () => this.flush());

        this._log('CallieSignal initialized', { sessionId: this.sessionId });
    },

    /**
     * Enable automatic tracking of common events
     */
    enableAutoTracking() {
        // Page views
        this.track('page_view', {
            url: window.location.href,
            title: document.title,
            referrer: document.referrer,
        });

        // Clicks
        document.addEventListener('click', (e) => {
            const target = e.target.closest('a, button, [data-track]');
            if (target) {
                this.track('click', {
                    tag: target.tagName,
                    id: target.id,
                    class: target.className,
                    text: target.textContent?.slice(0, 50),
                    href: target.href,
                });
            }
        });

        // Input focus
        document.addEventListener('focusin', (e) => {
            if (e.target.matches('input, textarea, select')) {
                this.track('input_focus', {
                    type: e.target.type,
                    name: e.target.name,
                    id: e.target.id,
                });
            }
        });

        this._log('Auto tracking enabled');
    },

    /**
     * Track a custom event
     * @param {string} eventType - Type of event
     * @param {Object} eventData - Additional event data
     * @param {string} label - Optional label
     */
    track(eventType, eventData = {}, label = null) {
        if (!this.initialized) {
            console.warn('CallieSignal not initialized. Call init() first.');
            return;
        }

        const signal = {
            event_type: eventType,
            event_data: {
                ...eventData,
                timestamp: Date.now(),
                viewport: { w: window.innerWidth, h: window.innerHeight },
            },
            page_url: window.location.pathname,
            session_id: this.sessionId,
            user_id: this.config.userId,
            label: label,
        };

        // Update counts
        this.eventCounts[eventType] = (this.eventCounts[eventType] || 0) + 1;
        this._saveEventCounts();

        // Check rules
        this._checkRules(eventType);

        // Queue for batch send
        this.queue.push(signal);

        if (this.queue.length >= this.config.batchSize) {
            this.flush();
        }

        this._log(`Tracked: ${eventType}`, signal);
    },

    /**
     * Define a rule: when eventType reaches threshold, trigger signalName
     * @param {string} eventType - Event type to watch
     * @param {number} threshold - Count threshold
     * @param {string} signalName - Signal to emit
     */
    when(eventType, threshold, signalName) {
        this.rules.push({ eventType, threshold, signalName, triggered: false });
        this._log(`Rule added: ${eventType} x ${threshold} → ${signalName}`);
    },

    /**
     * Listen for a signal
     * @param {string} signalName - Signal to listen for
     * @param {Function} callback - Callback function
     */
    on(signalName, callback) {
        if (!this.listeners[signalName]) {
            this.listeners[signalName] = [];
        }
        this.listeners[signalName].push(callback);
    },

    /**
     * Emit a signal
     * @param {string} signalName - Signal name
     * @param {Object} data - Data to pass to listeners
     */
    emit(signalName, data = {}) {
        const callbacks = this.listeners[signalName] || [];
        callbacks.forEach(cb => cb(data));

        // Track the signal as an event
        this.track('signal_triggered', { signal: signalName, ...data }, signalName);
    },

    // =========================================================
    // Detection Methods
    // =========================================================

    /**
     * Detect user hesitation (no activity for X ms)
     * @param {string} signalName - Signal to emit
     * @param {number} timeout - Timeout in ms (default 5000)
     */
    detectHesitation(signalName = 'user_hesitating', timeout = 5000) {
        let timer;
        const reset = () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                this.emit(signalName, { timeout });
            }, timeout);
        };

        ['mousemove', 'keydown', 'scroll', 'click'].forEach(event => {
            document.addEventListener(event, reset, { passive: true });
        });

        reset();
        this._log(`Hesitation detection enabled: ${timeout}ms`);
    },

    /**
     * Track form abandonment
     * @param {string} selector - Form selector
     */
    trackFormAbandonment(selector) {
        const form = document.querySelector(selector);
        if (!form) return;

        let interacted = false;

        form.addEventListener('focusin', () => { interacted = true; });

        window.addEventListener('beforeunload', () => {
            if (interacted && !form.dataset.submitted) {
                this.track('form_abandonment', {
                    form: selector,
                    fields: Array.from(form.elements).map(e => e.name).filter(Boolean),
                });
            }
        });

        form.addEventListener('submit', () => {
            form.dataset.submitted = 'true';
        });

        this._log(`Form abandonment tracking: ${selector}`);
    },

    /**
     * Detect exit intent (mouse moves toward top of viewport)
     */
    detectExitIntent() {
        let triggered = false;

        document.addEventListener('mouseout', (e) => {
            if (triggered) return;
            if (e.clientY < 10 && e.relatedTarget === null) {
                triggered = true;
                this.emit('exit_intent', { x: e.clientX, y: e.clientY });
            }
        });

        this._log('Exit intent detection enabled');
    },

    /**
     * Track scroll depth
     * @param {number[]} thresholds - Percentages to track (default [25, 50, 75, 100])
     */
    trackScrollDepth(thresholds = [25, 50, 75, 100]) {
        const tracked = new Set();

        const check = () => {
            const scrollPercent = Math.round(
                (window.scrollY / (document.body.scrollHeight - window.innerHeight)) * 100
            );

            thresholds.forEach(threshold => {
                if (scrollPercent >= threshold && !tracked.has(threshold)) {
                    tracked.add(threshold);
                    this.track('scroll_depth', { depth: threshold });
                }
            });
        };

        window.addEventListener('scroll', check, { passive: true });
        this._log('Scroll depth tracking enabled');
    },

    /**
     * Detect rage clicks (multiple clicks in short time)
     * @param {number} clickCount - Number of clicks (default 3)
     * @param {number} timeWindow - Time window in ms (default 500)
     */
    detectRageClicks(clickCount = 3, timeWindow = 500) {
        const clicks = [];

        document.addEventListener('click', (e) => {
            const now = Date.now();
            clicks.push({ time: now, x: e.clientX, y: e.clientY });

            // Keep only recent clicks
            while (clicks.length > 0 && now - clicks[0].time > timeWindow) {
                clicks.shift();
            }

            if (clicks.length >= clickCount) {
                // Check if clicks are in same area (within 50px)
                const firstClick = clicks[0];
                const allClose = clicks.every(c =>
                    Math.abs(c.x - firstClick.x) < 50 && Math.abs(c.y - firstClick.y) < 50
                );

                if (allClose) {
                    this.emit('rage_click', {
                        clicks: clicks.length,
                        element: e.target.tagName,
                        position: { x: e.clientX, y: e.clientY },
                    });
                    clicks.length = 0; // Reset
                }
            }
        });

        this._log('Rage click detection enabled');
    },

    // =========================================================
    // Utility Methods
    // =========================================================

    /**
     * Set the current user ID
     * @param {number|string} userId 
     */
    setUserId(userId) {
        this.config.userId = userId;
        this._log(`User ID set: ${userId}`);
    },

    /**
     * Get current session ID
     */
    getSessionId() {
        return this.sessionId;
    },

    /**
     * Get event counts
     */
    getCounts() {
        return { ...this.eventCounts };
    },

    /**
     * Flush queued events to server
     */
    async flush() {
        if (this.queue.length === 0) return;

        const signals = [...this.queue];
        this.queue = [];

        try {
            const response = await fetch(this.config.endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ signals }),
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            this._log(`Flushed ${signals.length} signals`);
        } catch (error) {
            // Re-queue on failure
            this.queue.unshift(...signals);
            this._log('Flush failed, re-queued', error);
        }
    },

    /**
     * Reset all tracking data
     */
    reset() {
        this.eventCounts = {};
        this.queue = [];
        this.rules.forEach(r => r.triggered = false);
        this._saveEventCounts();
        this._log('Reset complete');
    },

    // =========================================================
    // Private Methods
    // =========================================================

    _getOrCreateSessionId() {
        const key = 'callie_session_id';
        const storage = this.config.storageType === 'local' ? localStorage : sessionStorage;
        let id = storage.getItem(key);

        if (!id) {
            id = 'sess_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now();
            storage.setItem(key, id);
        }

        return id;
    },

    _loadEventCounts() {
        const key = 'callie_event_counts';
        const storage = this.config.storageType === 'local' ? localStorage : sessionStorage;
        try {
            return JSON.parse(storage.getItem(key) || '{}');
        } catch {
            return {};
        }
    },

    _saveEventCounts() {
        const key = 'callie_event_counts';
        const storage = this.config.storageType === 'local' ? localStorage : sessionStorage;
        storage.setItem(key, JSON.stringify(this.eventCounts));
    },

    _checkRules(eventType) {
        this.rules.forEach(rule => {
            if (rule.triggered) return;
            if (rule.eventType !== eventType) return;

            const count = this.eventCounts[eventType] || 0;
            if (count >= rule.threshold) {
                rule.triggered = true;
                this.emit(rule.signalName, { eventType, count, threshold: rule.threshold });
            }
        });
    },

    _startFlushTimer() {
        if (this.flushTimer) clearInterval(this.flushTimer);
        this.flushTimer = setInterval(() => this.flush(), this.config.flushInterval);
    },

    _log(...args) {
        if (this.config.debug) {
            console.log('[CallieSignal]', ...args);
        }
    },
};

export default CallieSignal;
