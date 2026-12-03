(function() {

  // Anti-Sybil Addon Management & Direct Authentication

  // Retire legacy persistent identifiers; the normal first-party cookie remains.
  try { localStorage.removeItem('__rz_vault_token'); } catch {}
  try { if (window.indexedDB) window.indexedDB.deleteDatabase('rz_security_vault'); } catch {}

  const authModal = document.getElementById('auth-modal');
  const guestButton = document.getElementById('guest-access');
  const personalButton = document.getElementById('personal-addon-btn');
  let currentUser;
  let currentSlug;
  let copyTimer;

  function setStatus(id, message) {
    const status = document.getElementById(id);
    status.hidden = !message;
    status.textContent = message;
  }

  function getManifestUrl() {
    const path = currentSlug ? '/u/' + encodeURIComponent(currentSlug) + '/manifest.json' : '/manifest.json';
    return new URL(path, location.origin).href;
  }

  function updateAddonView() {
    const url = getManifestUrl();
    const link = document.getElementById('addon-url');
    link.href = url;
    link.textContent = url;
    document.getElementById('addon-url-label').textContent = currentSlug ? 'Personal addon URL' : 'Public addon URL';
    document.getElementById('install-bitchord-btn').href = 'bitchord://install-addon?url=' + encodeURIComponent(url);
    personalButton.hidden = Boolean(currentSlug);
  }

  function renderAuthState(user) {
    currentUser = user;
    document.getElementById('header-signin-btn').style.display = user ? 'none' : '';
    document.getElementById('header-user-pill').style.display = user ? 'inline-flex' : 'none';
    if (user) {
      const name = user.name || (user.email || '').split('@')[0] || 'Guest';
      document.getElementById('header-user-email').textContent = name;
      document.getElementById('header-user-avatar').textContent = name[0].toUpperCase();
    }
    updateAddonView();
  }

  window.openAuthModal = function() {
    setStatus('auth-feedback', '');
    if (!authModal.open) authModal.showModal();
  };
  window.closeAuthModal = () => authModal.close();
  authModal.addEventListener('click', event => {
    if (event.target !== authModal) return;
    const rect = authModal.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) authModal.close();
  });
  window.usePublicAddon = function() {
    authModal.close();
    document.getElementById('addon-section').scrollIntoView();
    document.getElementById('addon-url').focus({ preventScroll: true });
  };

  async function claimUserAddon(token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch('/api/user/claim-addon', {
      method: 'POST',
      headers,
      body: JSON.stringify({})
    });
    const data = await response.json();
    if (!response.ok || !data.slug) throw new Error(data.error || 'Could not create a personal link.');
    if (data.isRevoked) throw new Error('Your personal link was revoked.');
    currentSlug = data.slug;
    updateAddonView();
  }

  window.continueAsGuest = async function() {
    guestButton.disabled = true;
    setStatus('auth-feedback', 'Creating your personal link…');
    try {
      let token;
      if (!currentUser) {
        const response = await fetch('/api/auth/guest', { method: 'POST' });
        const session = await response.json();
        if (!response.ok || !session.user) throw new Error('Could not start a guest session.');
        renderAuthState(session.user);
        token = session.token;
      }
      await claimUserAddon(token);
      window.usePublicAddon();
      setStatus('addon-help-status', 'Your personal link is ready to copy.');
    } catch (error) {
      setStatus('auth-feedback', error.message + ' You can still use the public link.');
    } finally {
      guestButton.disabled = false;
    }
  };

  window.signOutUser = async function() {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error('Sign-out failed. Please try again.');
      currentSlug = undefined;
      renderAuthState(null);
      setStatus('addon-help-status', 'Signed out. The public addon link is ready to copy.');
    } catch (error) { setStatus('addon-help-status', error.message); }
  };

  async function loadSession() {
    try {
      const response = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!data.authenticated || !data.user || currentUser) return;
      currentSlug = data.addon && !data.addon.isRevoked ? data.addon.slug : undefined;
      renderAuthState(data.user);
      if (data.addon?.isRevoked) {
        setStatus('addon-help-status', 'Your personal link was revoked. The public link is available.');
      } else if (!currentSlug && data.user.provider !== 'guest') {
        await claimUserAddon();
      }
    } catch (error) { setStatus('addon-help-status', 'Your personal link could not be loaded. The public link is available.'); }
  }

  const authParams = new URLSearchParams(location.search);
  if (authParams.has('auth') || authParams.has('auth_error')) {
    setStatus('addon-help-status', authParams.get('auth_error') || 'Signed in.');
    history.replaceState({}, document.title, location.pathname + location.hash);
  }
  updateAddonView();
  void loadSession();
  fetch('/api/auth/providers').then(response => response.ok ? response.json() : {}).then(providers => {
    document.querySelectorAll('[data-auth-provider]').forEach(link => { link.hidden = providers[link.dataset.authProvider] !== true; });
  }).catch(() => {});

  window.copyAddonLink = async function() {
    const url = getManifestUrl();
    try {
      await navigator.clipboard.writeText(url);
      const label = document.getElementById('copy-btn-text');
      label.textContent = 'Copied';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => { label.textContent = 'Copy URL'; }, 2000);
      setStatus('addon-help-status', 'Link copied. Paste it into your music app.');
    } catch { prompt('Copy the addon link', url); }
  };

  // QR Modal
  window.openQrModal = function() {
    var modal = document.getElementById('qr-modal');
    var url = getManifestUrl();
    var modalUrl = document.getElementById('qr-modal-url');
    if (modalUrl) modalUrl.innerText = url;

    var qrBox = document.getElementById('qr-code-svg-box');
    if (qrBox) {
      qrBox.innerHTML = '<img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=' + encodeURIComponent(url) + '" width="200" height="200" alt="QR Code" style="display:block;">';
    }
    if (modal) modal.style.display = 'flex';
  };

  window.closeQrModal = function() {
    var modal = document.getElementById('qr-modal');
    if (modal) modal.style.display = 'none';
  };

  // Instructions Toggle
  window.toggleInstructions = function() {
    var body = document.getElementById('instructions-body');
    var chevron = document.getElementById('chevron-instructions');
    if (!body) return;
    if (body.style.display === 'none' || !body.style.display) {
      body.style.display = 'grid';
      if (chevron) chevron.style.transform = 'rotate(180deg)';
    } else {
      body.style.display = 'none';
      if (chevron) chevron.style.transform = 'rotate(0deg)';
    }
  };

  var gatewayStatus = document.getElementById('gateway-status');
  var gatewayRetry = document.getElementById('gateway-retry');
  var checkingGateway = false;
  var gatewaySuccesses = 0;

  function markGatewayOnline() {
    gatewaySuccesses++;
    gatewayRetry.hidden = true;
    gatewayStatus.dataset.state = 'online';
    gatewayStatus.textContent = 'Gateway online';
  }

  async function measureGateway() {
    var controller = new AbortController();
    var timeout = setTimeout(function() { controller.abort(); }, 12000);
    var started = performance.now();
    try {
      var response = await fetch('/health', { cache: 'no-store', signal: controller.signal });
      if (!response.ok || (await response.json())?.ok !== true) {
        throw new Error('Invalid gateway health response');
      }
      return Math.round(performance.now() - started);
    } finally {
      clearTimeout(timeout);
    }
  }

  async function checkGateway() {
    if (checkingGateway) return;
    checkingGateway = true;
    var previousSuccesses = gatewaySuccesses;
    if (document.activeElement === gatewayRetry) gatewayStatus.focus();
    gatewayRetry.hidden = true;
    gatewayStatus.dataset.state = 'checking';
    gatewayStatus.textContent = 'Checking gateway';
    var delays = [1500, 4000];
    try {
      for (var attempt = 0; gatewaySuccesses === previousSuccesses; attempt++) {
        try {
          await measureGateway();
          markGatewayOnline();
          return;
        } catch {
          // A newer search, stream, or ping response is stronger evidence than this failed probe.
          if (gatewaySuccesses !== previousSuccesses) return;
          if (attempt === delays.length) {
            gatewayStatus.dataset.state = 'offline';
            gatewayStatus.textContent = 'Health check failed';
            gatewayRetry.hidden = false;
            return;
          }
          gatewayStatus.textContent = 'Waiting for gateway';
          await new Promise(function(resolve) { setTimeout(resolve, delays[attempt]); });
        }
      }
    } finally {
      checkingGateway = false;
    }
  }

  window.addEventListener('relay:gateway-response', markGatewayOnline);
  gatewayRetry.addEventListener('click', checkGateway);
  window.addEventListener('online', checkGateway);
  checkGateway();

  window.runLivePingCheck = async function() {
    var button = document.getElementById('ping-btn');
    var label = document.getElementById('ping-btn-text');
    button.disabled = true;
    label.textContent = 'Testing gateway';
    try {
      var latency = await measureGateway();
      markGatewayOnline();
      label.textContent = 'Gateway · ' + latency + ' ms';
    } catch {
      label.textContent = 'Test failed · Retry';
    } finally {
      button.disabled = false;
    }
  };
})();
