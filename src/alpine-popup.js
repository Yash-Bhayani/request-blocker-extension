import Alpine from './main.js'

Alpine.data('popupManager', () => ({
    rules: [],
    currentHost: "",
    isGeneric: true,
    // Initialize with a default name so the UI doesn't break before fetch completes
    config: { name: "Web Surf Helper" },

    get activeSiteRules() {
        if (!this.currentHost) {
            return this.rules.filter(rule => !rule.domain || rule.domain.trim() === "");
        }

        return this.rules.filter(rule => {
            if (!rule.domain || rule.domain.trim() === "") return true;

            const targetDomains = rule.domain.split(',').map(d => d.trim().toLowerCase());
            const current = this.currentHost.toLowerCase();

            return targetDomains.some(d => current === d || current.endsWith('.' + d));
        });
    },

    async init() {
        try {
            const response = await fetch(chrome.runtime.getURL('config.json'));
            this.config = await response.json();
            this.isGeneric = this.config.isGeneric;
        } catch (e) {
            console.error("[Popup] Could not load config.json. Falling back to generic defaults.", e);
            this.isGeneric = true;
            this.config = { name: "Web Surf Helper", host_permissions: ["<all_urls>"] };
        }

        await this.loadRules();
        await this.getCurrentTabDomain();
    },

    async loadRules() {
        const result = (await chrome.storage.local.get('rules')) || {};
        this.rules = result.rules || [];
    },

    async getCurrentTabDomain() {
        try {
            let tabs = await chrome.tabs.query({ active: true, currentWindow: true });

            if (!tabs || tabs.length === 0 || !tabs[0].url) {
                tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
            }

            if (tabs && tabs.length > 0 && tabs[0].url) {
                const url = new URL(tabs[0].url);
                if (url.protocol.startsWith('http')) {
                    this.currentHost = url.hostname;
                }
            }
        } catch (e) {
            console.error("[Popup] Error reading tab:", e);
        }
    },

    async toggleRule(id, intendedState) {
        const rule = this.rules.find(r => r.id === id);
        if (!rule) return;

        // If turning the rule ON, demand permission first
        if (intendedState) {
            try {
                // Default to the permissions set in config.json
                let requestOrigins = this.config.host_permissions;

                // If it IS the generic extension, we want to try to be as specific as possible
                // based on the rule's target domains to avoid the scary `<all_urls>` warning.
                if (this.isGeneric && rule.domain && rule.domain.trim() !== "") {
                    requestOrigins = rule.domain.split(',').map(d => `*://*.${d.trim().replace(/^www\./, '')}/*`);
                }

                const granted = await chrome.permissions.request({ origins: requestOrigins });
                if (!granted) {
                    console.warn("[WebSurfHelper] User denied persistent permissions.");
                    return; // Stop execution
                }
            } catch (e) {
                console.warn("[WebSurfHelper] Permission request error or already granted:", e);
            }
        }

        // If we reach this line, they granted permission (or are turning it off)
        rule.active = intendedState;

        const cleanRules = JSON.parse(JSON.stringify(this.rules));
        await chrome.storage.local.set({ rules: cleanRules });

        this.rules = cleanRules;
    },

    async openOptions() {
        try {
            let domainParam = '';
            if (this.currentHost) {
                domainParam = `?domain=${encodeURIComponent(this.currentHost)}`;
            }

            const optionsUrl = chrome.runtime.getURL(`options.html${domainParam}`);
            await chrome.tabs.create({ url: optionsUrl });

        } catch (error) {
            console.warn("Falling back to default options page.", error);
            if (chrome.runtime.openOptionsPage) {
                chrome.runtime.openOptionsPage();
            } else {
                window.open(chrome.runtime.getURL('options.html'));
            }
        }
    }
}));

Alpine.start();