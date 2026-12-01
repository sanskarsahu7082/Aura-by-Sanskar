const $ = id => document.getElementById(id);

const API_BASE =
    `${window.location.protocol}//${window.location.hostname}:5000`;

let recognition = null;
let isListening = false;


// ==================================
// NAVIGATION
// ==================================

function showPage(page) {

    document.querySelectorAll('.page').forEach(p => {
        p.classList.add('hidden');
    });

    $(page).classList.remove('hidden');

    document.querySelectorAll('.nav').forEach(n => {
        n.classList.toggle('active', n.dataset.page === page);
    });

    const titles = {
        home: 'Dashboard',
        chat: 'AI Assistant',
        notes: 'My Notes',
        tasks: 'My Tasks',
        memory: 'Smart Memory',
        profile: 'Personal Profile',
        settings: 'Voice Settings',
        personality: 'AI Personality'
    };

    $('pageTitle').textContent = titles[page];

    if (page === 'memory') loadMemories();
    if (page === 'profile') loadProfile();
    if (page === 'settings') loadVoiceSettings();
    if (page === 'personality') loadPersonality();
}

document.querySelectorAll('.nav').forEach(button => {
    button.addEventListener('click', () => {
        showPage(button.dataset.page);
    });
});


// ==================================
// VOICE OUTPUT
// ==================================

function cleanTextForVoice(text) {

    return text
        .replace(/\p{Extended_Pictographic}/gu, '')
        .replace(/\*\*/g, '')
        .replace(/__/g, '')
        .replace(/~~/g, '')
        .replace(/\*/g, '')
        .replace(/_/g, '')
        .replace(/^#{1,6}\s*/gm, '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/^\s*>\s?/gm, '')
        .replace(/^\s*[-+]\s+/gm, '')
        .replace(/^\s*\d+\.\s+/gm, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{2,}/g, '. ')
        .trim();
}


function speakText(text) {

    if (!('speechSynthesis' in window)) return;

    stopSpeaking();

    const settings = getVoiceSettings();

    if (!settings.enabled) return;

    const cleanText = cleanTextForVoice(text);

    if (!cleanText) return;

    const speech = new SpeechSynthesisUtterance(cleanText);

    speech.lang = settings.language;
    speech.rate = settings.rate;
    speech.pitch = 1;

    const voices = speechSynthesis.getVoices();

    const matchingVoice = voices.find(voice =>
        voice.lang.toLowerCase() === settings.language.toLowerCase()
    );

    if (matchingVoice) speech.voice = matchingVoice;

    speechSynthesis.speak(speech);
}


function stopSpeaking() {

    if ('speechSynthesis' in window) {
        speechSynthesis.cancel();
    }
}


// STOP VOICE BUTTON

const stopButton = document.createElement('button');

stopButton.id = 'stopVoiceBtn';
stopButton.textContent = '⏹';
stopButton.title = 'Stop speaking';

$('voiceBtn').insertAdjacentElement('afterend', stopButton);

stopButton.addEventListener('click', stopSpeaking);


// ==================================
// CHAT SYSTEM
// ==================================

// SAVE CHAT MESSAGE

async function saveChatHistory(role, message) {

    try {

        const response = await fetch(`${API_BASE}/api/history`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                role: role,
                message: message
            })
        });

        if (!response.ok) {
            console.error('Could not save chat message.');
        }

    } catch (error) {

        console.error('Chat history save failed:', error);
    }
}


// LOAD PREVIOUS CHAT MESSAGES

async function loadChatHistory() {

    try {

        const response = await fetch(`${API_BASE}/api/history`);

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Could not load chat history');
        }

        const messages = Array.isArray(data)
            ? data
            : (data.messages || []);

        messages.forEach(item => {

            const role = item.role === 'user' ? 'user' : 'bot';

            addMessage(item.message, role);
        });

    } catch (error) {

        console.error('Chat history load failed:', error);
    }
}


// CLEAR ALL CHAT HISTORY

async function clearChatHistory() {

    if (!confirm('Are you sure you want to clear all chat history?')) {
        return;
    }

    try {

        const response = await fetch(`${API_BASE}/api/history`, {
            method: 'DELETE'
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Could not clear chat history');
        }

        const chatArea =
            $('chatMessages') ||
            $('chatMessagesContainer') ||
            $('messages');

        if (chatArea) {
            chatArea.replaceChildren();
        }

        alert('Chat history cleared successfully.');

    } catch (error) {

        alert('Unable to clear chat history: ' + error.message);
    }
}


// SEND MESSAGE

async function sendMessage() {

    const input = $('chatInput');
    const message = input.value.trim();

    if (!message) return;

    stopListening();
    stopSpeaking();

    addMessage(message, 'user');

    input.value = '';

    await saveChatHistory('user', message);

    const loadingMessage = addMessage(
        'AURA is thinking...',
        'bot'
    );

    try {

        const response = await fetch(
            `${API_BASE}/api/chat`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    message: message,
                    personality: getPersonalitySettings()
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Server error');
        }

        const reply = data.reply || 'No response received.';

        loadingMessage.textContent = reply;

        await saveChatHistory('assistant', reply);

        speakText(reply);

    } catch (error) {

        loadingMessage.textContent =
            'Connection error: ' + error.message;
    }
}


// ==================================
// VOICE INPUT
// ==================================

function startListening() {

    const SpeechRecognition =
        window.SpeechRecognition ||
        window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
        alert('Please use Google Chrome for voice recognition.');
        return;
    }

    if (isListening) {
        stopListening();
        return;
    }

    stopSpeaking();

    recognition = new SpeechRecognition();

    recognition.lang = getVoiceSettings().language;
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {

        isListening = true;

        $('voiceBtn').classList.add('listening');
        $('voiceBtn').textContent = '🔴';

        $('chatInput').placeholder = 'Listening...';
    };

    recognition.onresult = event => {

        $('chatInput').value =
            event.results[0][0].transcript;

        sendMessage();
    };

    recognition.onerror = event => {
        console.log('Voice error:', event.error);
    };

    recognition.onend = () => {

        isListening = false;

        $('voiceBtn').classList.remove('listening');
        $('voiceBtn').textContent = '🎙️';

        $('chatInput').placeholder = 'Ask AURA anything...';
    };

    try {
        recognition.start();
    } catch (error) {
        console.log(error);
    }
}


function stopListening() {

    if (recognition && isListening) {
        recognition.stop();
    }

    isListening = false;

    $('voiceBtn').classList.remove('listening');
    $('voiceBtn').textContent = '🎙️';

    $('chatInput').placeholder = 'Ask AURA anything...';
}

$('voiceBtn').addEventListener('click', startListening);


// ==================================
// SMART NOTES
// ==================================

function loadNotes() {

    const notes = JSON.parse(
        localStorage.getItem('auraNotes') || '[]'
    );

    $('notesList').replaceChildren();

    notes.forEach((note, index) => {

        const div = document.createElement('div');
        div.className = 'item';

        const span = document.createElement('span');
        span.textContent = note;

        const button = document.createElement('button');
        button.textContent = 'Delete';

        button.onclick = () => {

            notes.splice(index, 1);

            localStorage.setItem(
                'auraNotes',
                JSON.stringify(notes)
            );

            loadNotes();
        };

        div.append(span, button);
        $('notesList').appendChild(div);
    });
}


function saveNote() {

    const input = $('noteInput');

    if (!input.value.trim()) return;

    const notes = JSON.parse(
        localStorage.getItem('auraNotes') || '[]'
    );

    notes.push(input.value.trim());

    localStorage.setItem(
        'auraNotes',
        JSON.stringify(notes)
    );

    input.value = '';

    loadNotes();
}


// ==================================
// TASK MANAGER
// ==================================

function loadTasks() {

    const tasks = JSON.parse(
        localStorage.getItem('auraTasks') || '[]'
    );

    $('taskList').replaceChildren();

    tasks.forEach((task, index) => {

        const div = document.createElement('div');
        div.className = 'item';

        const span = document.createElement('span');
        span.textContent = task;

        const button = document.createElement('button');
        button.textContent = 'Complete';

        button.onclick = () => {

            tasks.splice(index, 1);

            localStorage.setItem(
                'auraTasks',
                JSON.stringify(tasks)
            );

            loadTasks();
        };

        div.append(span, button);
        $('taskList').appendChild(div);
    });
}


function addTask() {

    const input = $('taskInput');

    if (!input.value.trim()) return;

    const tasks = JSON.parse(
        localStorage.getItem('auraTasks') || '[]'
    );

    tasks.push(input.value.trim());

    localStorage.setItem(
        'auraTasks',
        JSON.stringify(tasks)
    );

    input.value = '';

    loadTasks();
}


$('taskInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
        addTask();
    }
});


// ==================================
// SMART MEMORY DASHBOARD
// ==================================

async function loadMemories() {

    const list = $('memoryList');
    const status = $('memoryStatus');

    status.textContent = 'Loading memories...';
    list.replaceChildren();

    try {

        const response = await fetch(
            `${API_BASE}/api/memories`
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Could not load memories');
        }

        const memories = Array.isArray(data)
            ? data
            : (data.memories || []);

        $('memoryCount').textContent = memories.length;

        if (memories.length === 0) {
            status.textContent =
                'No memories saved yet. Tell AURA: Remember that...';
            return;
        }

        status.textContent = 'Your saved memories:';

        memories.forEach(memory => {

            const id = memory.id;

            const memoryText =
                typeof memory === 'string'
                    ? memory
                    : memory.memory;

            const div = document.createElement('div');
            div.className = 'memory-item';

            const content = document.createElement('div');

            const text = document.createElement('div');
            text.className = 'memory-text';
            text.textContent = memoryText || '';

            const date = document.createElement('div');
            date.className = 'memory-date';
            date.textContent = memory.created_at || '';

            content.append(text, date);

            const button = document.createElement('button');
            button.className = 'memory-delete';
            button.textContent = 'Delete';

            button.addEventListener('click', () => {
                deleteMemory(id);
            });

            div.append(content, button);
            list.appendChild(div);
        });

    } catch (error) {

        status.textContent =
            'Unable to load memories: ' + error.message;
    }
}


// DELETE ONE MEMORY

async function deleteMemory(id) {

    if (id == null) {
        alert('Memory ID is missing.');
        return;
    }

    if (!confirm('Delete this memory?')) return;

    try {

        const response = await fetch(
            `${API_BASE}/api/memories/${id}`,
            { method: 'DELETE' }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Delete failed');
        }

        loadMemories();

    } catch (error) {

        alert('Error: ' + error.message);
    }
}


// CLEAR ALL MEMORIES

async function clearAllMemories() {

    if (!confirm('Are you sure you want to delete ALL memories?')) {
        return;
    }

    try {

        const response = await fetch(
            `${API_BASE}/api/memories`,
            { method: 'DELETE' }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Could not clear memories');
        }

        loadMemories();

    } catch (error) {

        alert('Error: ' + error.message);
    }
}


// ==================================
// PERSONAL PROFILE
// ==================================

function loadProfile() {

    const profile = JSON.parse(
        localStorage.getItem('auraProfile') || '{}'
    );

    $('profileName').value = profile.name || '';
    $('profileNickname').value = profile.nickname || '';
    $('profileAbout').value = profile.about || '';

    updateHeaderProfile(
        profile.name || profile.nickname || ''
    );
}


function saveProfile() {

    const profile = {
        name: $('profileName').value.trim(),
        nickname: $('profileNickname').value.trim(),
        about: $('profileAbout').value.trim()
    };

    if (!profile.name) {
        $('profileStatus').textContent =
            'Please enter your name first.';

        $('profileName').focus();
        return;
    }

    localStorage.setItem(
        'auraProfile',
        JSON.stringify(profile)
    );

    updateHeaderProfile(profile.name || profile.nickname);

    $('profileStatus').textContent =
        '✓ Profile saved successfully!';
}


function updateHeaderProfile(name) {

    const avatar = document.querySelector('header .profile');

    if (avatar) {
        avatar.textContent =
            name ? name.charAt(0).toUpperCase() : 'S';

        avatar.title = name || 'Your profile';
    }
}


// ==================================
// VOICE SETTINGS
// ==================================

const DEFAULT_VOICE_SETTINGS = {
    language: 'en-IN',
    rate: 1,
    enabled: true
};


function getVoiceSettings() {

    try {

        return {
            ...DEFAULT_VOICE_SETTINGS,
            ...JSON.parse(
                localStorage.getItem('auraVoiceSettings') || '{}'
            )
        };

    } catch (error) {

        return { ...DEFAULT_VOICE_SETTINGS };
    }
}


function loadVoiceSettings() {

    const settings = getVoiceSettings();

    const language = $('voiceLanguage');
    const rate = $('voiceRate');
    const enabled = $('voiceEnabled');
    const rateValue = $('voiceRateValue');

    if (!language || !rate || !enabled || !rateValue) return;

    language.value = settings.language;
    rate.value = settings.rate;
    enabled.checked = settings.enabled;

    rateValue.textContent =
        Number(settings.rate).toFixed(1) + 'x';
}


function saveVoiceSettings() {

    const language = $('voiceLanguage');
    const rate = $('voiceRate');
    const enabled = $('voiceEnabled');
    const status = $('voiceSettingsStatus');

    if (!language || !rate || !enabled) return;

    const settings = {
        language: language.value,
        rate: Number(rate.value),
        enabled: enabled.checked
    };

    localStorage.setItem(
        'auraVoiceSettings',
        JSON.stringify(settings)
    );

    if (status) {
        status.textContent =
            '✓ Voice settings saved successfully!';
    }
}


function previewVoice() {

    const settings = {
        language: $('voiceLanguage').value,
        rate: Number($('voiceRate').value),
        enabled: true
    };

    stopSpeaking();

    const preview = new SpeechSynthesisUtterance(
        settings.language === 'hi-IN'
            ? 'नमस्ते! मैं ऑरा हूँ। आपकी आवाज़ सेटिंग सही से काम कर रही है।'
            : 'Hello! I am AURA. Your voice settings are working correctly.'
    );

    preview.lang = settings.language;
    preview.rate = settings.rate;

    const voices = speechSynthesis.getVoices();

    const matchingVoice = voices.find(voice =>
        voice.lang.toLowerCase() === settings.language.toLowerCase()
    );

    if (matchingVoice) preview.voice = matchingVoice;

    speechSynthesis.speak(preview);
}


// ==================================
// AI PERSONALITY
// ==================================

const DEFAULT_PERSONALITY = {
    mode: 'friendly',
    instructions: ''
};


function getPersonalitySettings() {

    try {

        return {
            ...DEFAULT_PERSONALITY,
            ...JSON.parse(
                localStorage.getItem('auraPersonality') || '{}'
            )
        };

    } catch (error) {

        return { ...DEFAULT_PERSONALITY };
    }
}


function loadPersonality() {

    const settings = getPersonalitySettings();

    const selected = document.querySelector(
        `input[name="personality"][value="${settings.mode}"]`
    );

    if (selected) selected.checked = true;

    const instructions = $('customPersonality');

    if (instructions) {
        instructions.value = settings.instructions || '';
    }
}


function savePersonality() {

    const selected = document.querySelector(
        'input[name="personality"]:checked'
    );

    const instructions = $('customPersonality');
    const status = $('personalityStatus');

    if (!selected || !instructions || !status) return;

    const settings = {
        mode: selected.value,
        instructions: instructions.value.trim()
    };

    localStorage.setItem(
        'auraPersonality',
        JSON.stringify(settings)
    );

    status.textContent =
        '✓ Personality preferences saved successfully!';
}


// ==================================
// INITIALIZE AURA
// ==================================

loadNotes();
loadTasks();
loadProfile();
loadVoiceSettings();
loadPersonality();
loadChatHistory();