class QuizMasterApp {
    constructor() {
        this.testBanks = {};
        this.currentBank = null;
        this.currentQuestions = [];
        this.currentEditingBank = null;
        this.notes = {};
        this.currentEditingNote = null;
        this.noteHasChanges = false;
        this.tinymceInitialized = false;
        this.isFullscreen = false;
        this.quizState = {
            currentIndex: 0,
            answers: [],
            startTime: null,
            timeLimit: null,
            timerInterval: null,
            immediateMode: true,
            isActive: false
        };
        this.examLocked = false; 
        this.currentUser = null;
        this.isLoggedIn = false;           
        this.init();
    }

    init() {
        // Data is loaded after we know who is using the app (see boot())
        this.dataLoaded = false;
        this.setupEventListeners();
        this.setupConnectivity();
        document.addEventListener('input', (e) => { if (e.target && e.target.id) this.unflag(e.target.id); });
        document.addEventListener('change', (e) => { if (e.target && e.target.id) this.unflag(e.target.id); });
        this.setupAutoSaveOnUnload();
    }

    // ============================================
    // NOTES MODE FUNCTIONS
    // ============================================

    loadNotes() {
        // Only load from localStorage if not logged in
        if (!this.isLoggedIn) {
            const saved = localStorage.getItem('quizMasterNotes');
            if (saved) {
                try {
                    this.notes = this.normalizeNotes(JSON.parse(saved));
                } catch (error) {
                    console.error('Failed to load notes:', error);
                }
            }
        }
        this.updateNotesList();
    }

    async saveNotes() {
        if (!this.isLoggedIn) {
            localStorage.setItem('quizMasterNotes', JSON.stringify(this.notes));
            return true;
        }
        if (!this.dataLoaded) return false;
        try {
            await dbManager.saveNotes(this.notes);
            this.mirrorToDevice();
            return true;
        } catch (error) {
            console.error('Firebase notes save error:', error);
            return false;
        }
    }

    async saveNote() {
        const titleInput = document.getElementById('noteTitle');
        const title = titleInput.value.trim();
        
        // Get content specifically checking for TinyMCE initialization
        let content = '';
        if (this.tinymceInitialized && tinymce.get('noteContent')) {
            content = tinymce.get('noteContent').getContent();
        }

        if (!title) {
            this.flag('noteTitle', 'Add a title so you can find this note later.');
            return;
        }

        // DUPLICATE CHECK: 
        // We check if any OTHER note has this title.
        const isDuplicate = Object.keys(this.notes).some(key => {
            return key !== this.currentEditingNote && this.notes[key].title === title;
        });

        if (isDuplicate) {
            this.flag('noteTitle', 'You already have a note with this title. Change the title or open that note.');
            return;
        }

        // KEY ASSIGNMENT:
        // If it's the temporary "NEW" note, we give it a real Timestamp ID now.
        let key = this.currentEditingNote;
        if (key === "NEW_TEMP_NOTE") {
            key = Date.now().toString();
        }

        // Save into the main data object
        this.notes[key] = {
            title: title,
            content: content,
            lastModified: new Date().toISOString(),
            createdAt: this.notes[key]?.createdAt || new Date().toISOString(),
            isPDF: false
        };

        const success = await this.saveNotes();
        if (success) {
            this.currentEditingNote = key; // The note is now "Existing", update the pointer
            this.noteHasChanges = false;
            this.updateNotesList();
            this.showToast('Note saved. Find it in your notes list.', 'success');
        } else {
            this.showToast('Could not save the note. Your device storage may be full. Free some space and try again.', 'error');
        }
    }

    updateNotesList() {
        const list = document.getElementById('notesList');
        if (!list) return;

        list.innerHTML = '';

        Object.keys(this.notes).forEach(key => {
            const note = this.notes[key];
            const card = document.createElement('div');
            card.className = 'test-bank-card note-card'; // Keeps your existing styling
            
            const preview = note.content.replace(/<[^>]*>/g, '').substring(0, 100);
            const wordCount = note.content.split(/\s+/).filter(w => w.length > 0).length;
            
            const isPDF = note.isPDF === true;
            const icon = isPDF ? '📄' : '📝';

            const createdDate = note.createdAt ? new Date(note.createdAt) : new Date(note.lastModified);
            const formattedCreatedDate = `${String(createdDate.getMonth() + 1).padStart(2, '0')}/${String(createdDate.getDate()).padStart(2, '0')}/${createdDate.getFullYear()}`;
            const formattedCreatedTime = `${String(createdDate.getHours()).padStart(2, '0')}:${String(createdDate.getMinutes()).padStart(2, '0')}:${String(createdDate.getSeconds()).padStart(2, '0')}`;
            
            let editedHTML = '';
            if (!isPDF && note.lastModified && note.createdAt && note.lastModified !== note.createdAt) {
                const editedDate = new Date(note.lastModified);
                const editedFormattedDate = `${String(editedDate.getMonth() + 1).padStart(2, '0')}/${String(editedDate.getDate()).padStart(2, '0')}/${editedDate.getFullYear()}`;
                const editedFormattedTime = `${String(editedDate.getHours()).padStart(2, '0')}:${String(editedDate.getMinutes()).padStart(2, '0')}:${String(editedDate.getSeconds()).padStart(2, '0')}`;
                editedHTML = `<p style="margin: 3px 0; font-size: 0.8em; color: var(--text-muted); font-style: italic;">Edited: ${editedFormattedDate} | ${editedFormattedTime}</p>`;
            }

            // The innerHTML structure below is now identical to the Manage tab
            card.innerHTML = `
                <h3 style="margin-bottom: 15px;">${icon} ${this.escapeHtml(note.title)}</h3>
                
                <div class="bank-default-content">
                    <div style="display: flex; justify-content: space-between; align-items: start; gap: 15px;">
                        <div class="bank-info-section" style="flex: 1;">
                            <p style="margin: 3px 0;">${isPDF ? 'PDF Document' : 'Note Document'}</p>
                            <p style="margin: 3px 0; font-size: 0.8em; color: var(--text-muted); font-style: italic;">Created: ${formattedCreatedDate} | ${formattedCreatedTime}</p>
                            ${editedHTML}
                        </div>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; flex-shrink: 0;">
                            <button data-act="viewPDFNote" 
                                title="View" 
                                style="background: #28a745; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em;">
                                👁️
                            </button>
                            ${isPDF ? `
                                <button onclick="app.showToast('PDF notes are view only. Create a new note to write your own.', 'info'); event.stopPropagation();" 
                                    title="Edit (N/A)" 
                                    style="background: #6c757d; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: not-allowed; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em; opacity: 0.6;">
                                    ✏️
                                </button>
                            ` : `
                                <button data-act="openNote" 
                                    title="Edit" 
                                    style="background: #17a2b8; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em;">
                                    ✏️
                                </button>
                            `}
                            <button data-act="shareNote" 
                                title="Share" 
                                style="background: #667eea; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em;">
                                🔗
                            </button>
                            <button data-act="deleteNote" 
                                title="Delete" 
                                style="background: #dc3545; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em;">
                                🗑️
                            </button>
                        </div>
                    </div>
                </div>
                
                <div class="note-preview-content" style="display: none;">
                    ${!isPDF ? `
                        <p style="margin: 5px 0; font-size: 0.9em; color: var(--text-muted); font-style: italic; line-height: 1.6;">
                            ${UI.esc(preview)}${preview.length >= 100 ? '...' : ''}
                        </p>
                        <div style="display: flex; justify-content: space-between; align-items: center; margin: 10px 0 6px 0; font-weight: bold; border-top: 1px solid var(--border); padding-top: 8px; font-size: 0.85em;">
                            <span>📊 ${wordCount} words</span>
                        </div>
                    ` : '<p style="margin: 5px 0; font-size: 0.9em; color: var(--text-muted); font-style: italic;">Click "View" button to open PDF</p>'}
                </div>
            `;

            this.bindCardActions(card, key);
            card.addEventListener('click', (e) => {
                if (e.target.tagName === 'BUTTON' || e.target.closest('button')) return;
                const defaultContent = card.querySelector('.bank-default-content');
                const previewContent = card.querySelector('.note-preview-content');
                if (defaultContent.style.display === 'none') {
                    defaultContent.style.display = 'block';
                    previewContent.style.display = 'none';
                } else {
                    defaultContent.style.display = 'none';
                    previewContent.style.display = 'block';
                }
            });

            list.appendChild(card);
        });

        if (Object.keys(this.notes).length === 0) {
            list.innerHTML = this.emptyState({ icon: '📝', title: 'No notes yet', text: 'Notes keep your study material next to your test banks. Write your first one.', label: 'Create a note', onclick: 'app.createNote()' });
        }
    }

    // ==================== NOTES SECTION ====================

    createNote() {
        // Find existing Untitled notes to determine the next number
        const existingTitles = Object.values(this.notes).map(n => n.title);
        let newTitle = "Untitled";
        let counter = 1;

        while (existingTitles.includes(newTitle)) {
            newTitle = `Untitled-${counter}`;
            counter++;
        }

        // Set state for a temporary session
        this.currentEditingNote = "NEW_TEMP_NOTE"; 
        this.noteHasChanges = true; 

        // UI Setup
        document.getElementById('notesList').style.display = 'none';
        document.getElementById('noteEditor').style.display = 'block';
        document.getElementById('noteTitle').value = newTitle;

        // Clear editor for the new note
        if (this.tinymceInitialized && tinymce.get('noteContent')) {
            tinymce.get('noteContent').setContent('');
        } else {
            this.initTinyMCE(); // Ensure editor loads if not ready
        }
        
        // Scroll to top so user sees the editor
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    async openNote(key) {
        this.currentEditingNote = key;
        const note = this.notes[key];
        
        document.getElementById('notesList').style.display = 'none';
        document.getElementById('noteEditor').style.display = 'block';
        document.getElementById('noteTitle').value = note.title;
        
        if (!this.tinymceInitialized) {
            await this.initTinyMCE();
        }
        
        if (tinymce.get('noteContent')) {
            tinymce.get('noteContent').setContent(note.content || '');
        }
        
        this.noteHasChanges = false;
    }

    async initTinyMCE() {
        try {
            await tinymce.init({
                selector: '#noteContent',
                height: 500,
                menubar: true,
                plugins: [
                    'lists', 'link', 'image', 'table', 'code', 'wordcount',
                    'searchreplace', 'fullscreen', 'insertdatetime', 'media'
                ],
                toolbar: 'undo redo | blocks | bold italic underline strikethrough | ' +
                    'alignleft aligncenter alignright alignjustify | ' +
                    'bullist numlist outdent indent | link image table | ' +
                    'forecolor backcolor | removeformat | code fullscreen',
                license_key: 'gpl',
                branding: false,
                promotion: false,
                lists_indent_on_tab: true,
                content_style: `
                    body { 
                        font-family: Arial, sans-serif; 
                        font-size: 14px; 
                        color: #000000;
                    }
                    ul, ol { 
                        padding-left: 30px; 
                        margin: 10px 0;
                    }
                    li { 
                        margin: 5px 0; 
                    }
                `,
                setup: (editor) => {
                    editor.on('change', () => {
                        this.noteHasChanges = true;
                    });
                    editor.on('keyup', () => {
                        this.noteHasChanges = true;
                    });
                }
            });
            
            this.tinymceInitialized = true;
        } catch (error) {
            console.error('TinyMCE initialization error:', error);
            this.showToast('The editor did not load. This is usually a connection issue. Reload the page and try again.', 'error');
        }
    }

    async closeNoteEditor() {
        if (this.noteHasChanges) {
            const confirmClose = await this.ask('You have unsaved changes. Close anyway?');
            if (!confirmClose) return;
        }
        
        document.getElementById('noteEditor').style.display = 'none';
        document.getElementById('notesList').style.display = 'grid'; // Maintain your CSS grid
        
        if (tinymce.get('noteContent')) {
            tinymce.get('noteContent').setContent('');
        }
        
        this.currentEditingNote = null;
        this.noteHasChanges = false;
    }

    async deleteNote(noteId) {
        if (await this.ask('Are you sure you want to delete this note?')) {
            delete this.notes[noteId];
            await this.saveNotes();
            this.updateNotesList();
            this.showToast('Note deleted.', 'info');
        }
    }

    async shareNote(noteId) {
        if (!this.requireOnline('Sharing')) return;
        if (!this.isLoggedIn) {
            this.needLogin('share notes', 'Share links are stored online, so they need an account. Links expire after 1 hour.');
            return;
        }
        
        const note = this.notes[noteId];
        if (!note) {
            this.showToast('Could not find that note. It may have been deleted. Refresh and try again.', 'error');
            return;
        }
        
        this.currentShareKey = noteId;
        const singleNoteData = {};
        singleNoteData[noteId] = note;
        
        this.showLoading('Creating share link...');
        
        try {
            // Use the same share mechanism as test banks, but for notes
            const shareCode = await dbManager.createShareCode(noteId, singleNoteData, 'note');
            const shareLink = `QM-NOTE-${shareCode}`;
            
            document.getElementById('shareCodeOutput').value = shareLink;
            document.getElementById('shareModalTitle').textContent = `Share: ${note.title}`;
            document.getElementById('shareModal').classList.add('active');
            document.body.classList.add('modal-open');
            
            this.hideLoading();
        } catch (error) {
            this.hideLoading();
            console.error('Share error:', error);
            this.reportError(error, 'create the share link');
        }
    }

    // Export Note Function
    async exportNote() {
        if (!this.currentEditingNote) {
            this.showToast('Open a note first, then export it.', 'warning');
            return;
        }

        const note = this.notes[this.currentEditingNote];
        const exportFormat = await UI.choose({
            title: 'Export note',
            message: 'Choose a file format:',
            icon: '📥',
            options: [
                { value: '1', icon: '📄', label: 'PDF', description: 'Best for printing and sharing' },
                { value: '2', icon: '📝', label: 'DOCX', description: 'Opens in Microsoft Word' },
                { value: '3', icon: '🗒️', label: 'TXT', description: 'Plain text only' },
                { value: '4', icon: '🌐', label: 'HTML', description: 'Web page file' }
            ]
        });

        if (!exportFormat) {
            return;
        }

        this.showLoading('Exporting note...');

        try {
            const title = note.title || 'Untitled';
            const editor = tinymce.get('noteContent');
            const content = editor ? editor.getContent() : note.content;
            
            if (!content || content.trim() === '' || content === '<p></p>') {
                this.hideLoading();
                this.showToast('This note is empty. Add some text, then export it.', 'warning');
                return;
            }
            
            if (exportFormat === '1') {
                await this.exportNoteToPDF(title, content);
            } else if (exportFormat === '2') {
                await this.exportNoteToDOCX(title, content);
            } else if (exportFormat === '3') {
                await this.exportNoteToTXT(title, content);
            } else if (exportFormat === '4') {
                await this.exportNoteToHTML(title, content);
            }

            this.hideLoading();
            this.showToast('Note exported. Check your downloads folder.', 'success');
        } catch (error) {
            this.hideLoading();
            console.error('Export error:', error);
            this.showToast('Could not export the note. Try another format, or reload and try again.', 'error');
        }
    }

    async exportNoteToPDF(title, content) {
        const tempDiv = document.createElement('div');
        
        // Clean HTML with no extra padding/margins
        const htmlContent = `
            <div style="font-family: Arial, sans-serif; color: #000000; background: #ffffff;">
                <h2 style="color: var(--accent); margin: 0 0 15px 0; font-size: 20pt; border-bottom: 1px solid #eee; padding-bottom: 5px;">${UI.esc(title)}</h2>
                <div style="font-size: 12pt; line-height: 1.5; color: #000000;">
                    ${UI.sanitize(content)}
                </div>
            </div>
        `;
        
        tempDiv.innerHTML = htmlContent;
        
        const style = document.createElement('style');
        style.textContent = `
            /* Reset all default margins/padding */
            * { box-sizing: border-box; }
            body { margin: 0; padding: 0; }
            p { margin: 0 0 10px 0 !important; }
            ul, ol { margin: 5px 0 !important; padding-left: 25px !important; }
            li { margin: 2px 0 !important; }
            h1, h2, h3, h4, h5, h6 { margin-top: 0 !important; }
        `;
        tempDiv.appendChild(style);

        const opt = {
            margin: [25.4, 25.4, 25.4, 25.4], // 1 inch = 25.4mm (top, right, bottom, left)
            filename: `${title.replace(/[^a-z0-9]/gi, '_')}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { 
                scale: 2, 
                useCORS: true,
                logging: false,
                backgroundColor: '#ffffff'
            },
            jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' } // Changed to letter format
        };

        try {
            await html2pdf().set(opt).from(tempDiv).save();
        } catch (error) {
            console.error('PDF generation error:', error);
            throw error;
        }
    }

    async exportNoteToDOCX(title, content) {
        const html = `
    <!DOCTYPE html>
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
        <meta charset='utf-8'>
        <title>${title}</title>
        <!--[if gte mso 9]>
        <xml>
            <w:WordDocument>
                <w:View>Print</w:View>
                <w:Zoom>100</w:Zoom>
            </w:WordDocument>
        </xml>
        <![endif]-->
        <style>
            @page {
                margin: 1in;
            }
            body { 
                font-family: Arial, sans-serif; 
                font-size: 12pt; 
                line-height: 1.6; 
            }
            ul, ol {
                margin: 10px 0;
                padding-left: 30px;
            }
            li {
                margin: 5px 0;
            }
            table { 
                border-collapse: collapse; 
                width: 100%; 
            }
            td, th { 
                border: 1px solid #ddd; 
                padding: 8px; 
            }
        </style>
    </head>
    <body>
        <h1>${title}</h1>
        ${content}
    </body>
    </html>`;
        
        const blob = new Blob(['\ufeff', html], {
            type: 'application/msword'
        });
        
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${title.replace(/[^a-z0-9]/gi, '_')}.doc`;
        link.click();
        URL.revokeObjectURL(url);
    }

    async exportNoteToTXT(title, content) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = content;
        const txtContent = tempDiv.innerText || tempDiv.textContent;
        
        const blob = new Blob([txtContent], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${title.replace(/[^a-z0-9]/gi, '_')}.txt`;
        link.click();
        URL.revokeObjectURL(url);
    }

    
    async exportNoteToHTML(title, content) {
        const htmlContent = `<!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <title>${title}</title>
        <style>
            body { 
                font-family: Arial, sans-serif; 
                padding: 40px; 
                max-width: 800px; 
                margin: 0 auto; 
                line-height: 1.6; 
            }
            h1 { color: var(--accent); }
            ul, ol {
                margin: 10px 0;
                padding-left: 30px;
            }
            li {
                margin: 5px 0;
            }
            table { 
                border-collapse: collapse; 
                width: 100%; 
                margin: 20px 0; 
            }
            td, th { 
                border: 1px solid #ddd; 
                padding: 8px; 
                text-align: left; 
            }
            th { 
                background-color: var(--accent); 
                color: white; 
            }
            img { 
                max-width: 100%; 
                height: auto; 
            }
        </style>
    </head>
    <body>
        <h1>${title}</h1>
        ${content}
    </body>
    </html>`;
        
        const blob = new Blob([htmlContent], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${title.replace(/[^a-z0-9]/gi, '_')}.html`;
        link.click();
        URL.revokeObjectURL(url);
    }

    // Import Note File
    async handleNoteFileUpload(event) {
        const file = event.target.files[0];
        if (!file) return;

        this.showLoading('Importing file...');

        try {
            const fileType = file.type;
            const fileName = file.name;

            if (fileType === 'text/plain') {
                // Handle TXT files
                const text = await file.text();
                document.getElementById('noteContent').innerHTML = text.replace(/\n/g, '<br>');
                this.showToast('File added to your note. Review it, then save.', 'success');
            } else if (fileType.includes('image')) {
                // Handle images
                const reader = new FileReader();
                reader.onload = (e) => {
                    const img = `<img src="${e.target.result}" style="max-width: 100%; height: auto; border-radius: 8px; margin: 10px 0;">`;
                    document.getElementById('noteContent').innerHTML += img;
                    this.showToast('Image added to your note. Save the note to keep it.', 'success');
                };
                reader.readAsDataURL(file);
            } else {
                this.showToast('This file type cannot be imported. Copy the text and paste it into the note instead.', 'warning');
            }

            this.hideLoading();
        } catch (error) {
            this.hideLoading();
            console.error('Import error:', error);
            this.showToast('Could not import that file. It may be damaged or unsupported. Try a TXT or image file.', 'error');
        }

        event.target.value = '';
    }

    importPDFNote() {
        document.getElementById('pdfNoteInput').click();
    }

    async handlePDFImport(event) {
        const file = event.target.files[0];
        if (!file) return;

        if (file.type !== 'application/pdf') {
            this.showToast('That is not a PDF. Choose a file that ends in .pdf.', 'warning');
            event.target.value = '';
            return;
        }

        this.showLoading('Importing PDF...');

        try {
            const reader = new FileReader();
            reader.onload = (e) => {
                const pdfData = e.target.result;
                const fileName = file.name.replace('.pdf', '');
                
                // Auto-save to notes immediately
                const noteId = `pdf_${Date.now()}`;
                this.notes[noteId] = {
                    title: fileName,
                    content: '',
                    pdfData: pdfData,
                    isPDF: true,
                    createdAt: new Date().toISOString(),
                    lastModified: new Date().toISOString()
                };
                
                this.saveNotes();
                this.updateNotesList();
                
                // Show PDF viewer
                this.currentPDFData = {
                    name: file.name,
                    data: pdfData
                };
                
                document.getElementById('pdfFrame').src = pdfData;
                document.getElementById('pdfViewerModal').classList.add('active');
                document.body.classList.add('modal-open');
                
                this.hideLoading();
                this.showToast('PDF added to your notes. Open it from the notes list.', 'success');
            };
            reader.readAsDataURL(file);
        } catch (error) {
            this.hideLoading();
            console.error('PDF load error:', error);
            this.showToast('Could not read that PDF. It may be damaged or password protected. Try another file.', 'error');
        }

        event.target.value = '';
    }
    
    viewPDFNote(noteId) {
        const note = this.notes[noteId];
        if (!note) return;
        
        if (note.isPDF) {
            // For PDF notes, open in PDF viewer
            this.currentPDFData = {
                name: note.title + '.pdf',
                data: note.pdfData
            };
            
            document.getElementById('pdfFrame').src = note.pdfData;
            document.getElementById('pdfViewerModal').classList.add('active');
            document.body.classList.add('modal-open');
        } else {
            // For regular notes, show preview in modal
            this.showNotePreviewModal(note);
        }
    }
    
    showNotePreviewModal(note) {
        // Create a simple preview modal
        const existingModal = document.getElementById('notePreviewModal');
        if (existingModal) {
            existingModal.remove();
        }
        
        const modal = document.createElement('div');
        modal.id = 'notePreviewModal';
        modal.className = 'modal active';
        modal.innerHTML = `
            <div class="modal-content" style="max-width: 900px; max-height: 90vh; display: flex; flex-direction: column;">
                <div class="modal-header" style="flex-shrink: 0;">
                    <h2 style="margin: 0;">${this.escapeHtml(note.title)}</h2>
                    <button class="modal-close-btn" onclick="app.closeNotePreviewModal()">×</button>
                </div>
                <div style="flex: 1; overflow-y: auto; padding: 20px; background: #ffffff; color: #000000; border-radius: 0 0 12px 12px;">
                    ${UI.sanitize(note.content)}
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        document.body.classList.add('modal-open');
    }
    
    closeNotePreviewModal() {
        const modal = document.getElementById('notePreviewModal');
        if (modal) {
            modal.remove();
        }
        document.body.classList.remove('modal-open');
    }

    closePDFViewer() {
        document.getElementById('pdfViewerModal').classList.remove('active');
        document.body.classList.remove('modal-open');
        document.getElementById('pdfFrame').src = '';
        
        // Exit fullscreen if active
        if (document.fullscreenElement) {
            document.exitFullscreen();
        }
    }

    togglePDFFullscreen() {
        const modal = document.getElementById('pdfViewerModal').querySelector('.modal-content');
        const icon = document.getElementById('fullscreenIcon');
        
        if (!document.fullscreenElement) {
            modal.requestFullscreen().catch(err => {
                console.error('Fullscreen error:', err);
                this.showToast('Your browser does not allow full screen here. Use the browser menu instead.', 'warning');
            });
            icon.textContent = '⛶';
        } else {
            document.exitFullscreen();
            icon.textContent = '⛶';
        }
    }

    // Helper function for HTML escaping (add this if it doesn't exist)
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    setupEventListeners() {
        const timerCheckbox = document.getElementById('timerEnabled');
        if (timerCheckbox) {
            timerCheckbox.addEventListener('change', () => {
                document.getElementById('timerInput').style.display = 
                    timerCheckbox.checked ? 'block' : 'none';
            });
        }

        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    modal.classList.remove('active');
                }
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeAllModals();
            }
        });

        // Add keyboard navigation for quiz results (mobile arrow keys)
        document.addEventListener('keydown', (e) => {
            if (this.quizResults && this.quizResults.answers) {
                if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    this.navigateResults('prev');
                } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    this.navigateResults('next');
                }
            }
        });

        // Prevent double-tap zoom on buttons
        let lastTouchEnd = 0;
        document.addEventListener('touchend', (e) => {
            const now = Date.now();
            if (now - lastTouchEnd <= 300) {
                e.preventDefault();
            }
            lastTouchEnd = now;
        }, false);

        // Add swipe gestures for flashcards (optional enhancement)
        this.setupSwipeGestures();
    }

    setupSwipeGestures() {
        this.touchStartX = 0;
        this.touchEndX = 0;
        
        document.addEventListener('touchstart', (e) => {
            this.touchStartX = e.changedTouches[0].screenX;
        }, { passive: true });
        
        document.addEventListener('touchend', (e) => {
            this.touchEndX = e.changedTouches[0].screenX;
            this.handleSwipe();
        }, { passive: true });
    }

    handleSwipe() {
        const swipeThreshold = 60;
        if (this.examLocked && !this.quizResults) return;
        const diff = this.touchStartX - this.touchEndX;
        
        // Swipe left (next card in study mode)
        if (diff > swipeThreshold && this.currentStudyBank && document.getElementById('studyContainer').style.display === 'block') {
            this.nextCard();
        }
        
        // Swipe right (previous card in study mode)
        if (diff < -swipeThreshold && this.currentStudyBank && document.getElementById('studyContainer').style.display === 'block') {
            this.previousCard();
        }
        
        // Swipe left (next result in quiz results)
        if (diff > swipeThreshold && this.quizResults) {
            this.navigateResults('next');
        }
        
        // Swipe right (previous result in quiz results)
        if (diff < -swipeThreshold && this.quizResults) {
            this.navigateResults('prev');
        }
    }

    closeAllModals() {
        document.querySelectorAll('.modal').forEach(modal => {
            modal.classList.remove('active');
        });
    }

    // ============================================
    // DATA MANAGEMENT
    // ============================================

    loadData() {
        // Only load from localStorage if not logged in
        if (!this.isLoggedIn) {
            const saved = localStorage.getItem('quizMasterData');
            if (saved) {
                try {
                    this.testBanks = this.normalizeBanks(JSON.parse(saved));
                } catch (error) {
                    console.error('Failed to load data:', error);
                    this.showToast('Could not read your saved data on this device. Reload the page. If it keeps failing, clear site data.', 'error');
                }
            }
        }
    }

    async saveData() {
        if (!this.isLoggedIn) {
            // Fallback to localStorage if not logged in
            try {
                localStorage.setItem('quizMasterData', JSON.stringify(this.testBanks));
                return true;
            } catch (error) {
                if (error.name === 'QuotaExceededError') {
                    this.showToast('Your device storage is full. Delete old banks or notes, then try again.', 'error');
                } else {
                    this.showToast('Could not save your changes on this device. Free some storage and try again.', 'error');
                }
                return false;
            }
        }
        
        if (!this.dataLoaded) {
            this.showToast(this.sessionExpired ? 'You are logged out, so changes are not saved. Log in again to keep them.' : 'Your data is still loading. Wait a moment, then try again.', 'warning');
            return false;
        }
        try {
            await dbManager.saveTestBanks(this.testBanks);
            this.mirrorToDevice();
            return true;
        } catch (error) {
            console.error('Firebase save error:', error);
            this.reportError(error, 'save your changes');
            return false;
        }
    }






    // ============================================
    // UI HELPERS
    // ============================================

    showLoading(message = 'Loading...') {
        UI.showLoading(message);
    }

    hideLoading() {
        UI.hideLoading();
    }

    showToast(message, type = 'success', action = null) {
        UI.toast(message, type, action);
    }

    // ---------- inline validation (field level, how to fix) ----------
    flag(id, message) {
        const input = document.getElementById(id);
        if (!input) { this.showToast(message, 'warning'); return false; }
        input.setAttribute('aria-invalid', 'true');
        let err = document.getElementById(id + 'Err');
        if (!err) {
            err = document.createElement('small');
            err.id = id + 'Err';
            err.className = 'field-error';
            err.setAttribute('role', 'alert');
            (input.closest('.password-input-wrapper') || input).insertAdjacentElement('afterend', err);
            input.setAttribute('aria-describedby', id + 'Err');
        }
        err.textContent = message;
        try { input.focus({ preventScroll: true }); input.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ }
        return false;
    }

    unflag(id) {
        const input = document.getElementById(id);
        if (input) input.removeAttribute('aria-invalid');
        const err = document.getElementById(id + 'Err');
        if (err) err.textContent = '';
    }

    // ---------- state blocks ----------
    emptyState({ icon, title, text, label, onclick }) {
        return `<div class="state state-empty" role="status">
            <div class="state-icon" aria-hidden="true">${icon}</div>
            <h3>${UI.esc(title)}</h3>
            <p>${UI.esc(text)}</p>
            ${label ? `<button type="button" class="btn btn-primary" onclick="${onclick}">${UI.esc(label)}</button>` : ''}
        </div>`;
    }

    errorState({ title, text, label, onclick }) {
        return `<div class="state state-error" role="alert">
            <div class="state-icon" aria-hidden="true">⚠️</div>
            <h3>${UI.esc(title)}</h3>
            <p>${UI.esc(text)}</p>
            ${label ? `<button type="button" class="btn btn-primary" onclick="${onclick}">${UI.esc(label)}</button>` : ''}
        </div>`;
    }

    skeletonCards(n = 3) {
        const card = `<div class="test-bank-card skeleton-card" aria-hidden="true">
            <div class="sk sk-title"></div>
            <div class="sk sk-line"></div>
            <div class="sk sk-line short"></div>
            <div class="sk-row"><div class="sk sk-btn"></div><div class="sk sk-btn"></div><div class="sk sk-btn"></div></div>
        </div>`;
        return `<span class="sr-only" role="status">Loading</span>` + card.repeat(n);
    }

    skeletonStats() {
        const stat = '<div class="sk sk-stat"></div>';
        return `<span class="sr-only" role="status">Loading</span><div class="sk-stats" aria-hidden="true">${stat.repeat(3)}</div>${this.skeletonCards(2)}`;
    }

    showSkeletons() {
        const banks = document.getElementById('testBankList');
        const notes = document.getElementById('notesList');
        const stats = document.getElementById('analyticsContent');
        if (banks) banks.innerHTML = this.skeletonCards(3);
        if (notes) notes.innerHTML = this.skeletonCards(2);
        if (stats) stats.innerHTML = this.skeletonStats();
    }

    goTo(tab, focusId) {
        this.switchTab(tab);
        if (focusId) setTimeout(() => { const el = document.getElementById(focusId); if (el) el.focus(); }, 80);
    }

    // ---------- errors: what went wrong, whose fault, how to fix ----------
    describeError(error, action) {
        const code = (error && error.code) || '';
        const msg = (error && error.message) || '';
        if (!navigator.onLine || code === 'unavailable' || code === 'auth/network-request-failed' || /network|offline|failed to fetch/i.test(msg)) {
            return { kind: 'network', text: `Could not ${action}. You are offline or the connection is weak. Check your internet and try again.` };
        }
        if (code === 'unauthenticated' || code === 'auth/user-token-expired' || code === 'auth/user-disabled') {
            return { kind: 'session', text: `Could not ${action}. Your session ended.` };
        }
        if (code === 'permission-denied') {
            return { kind: 'permission', text: `Could not ${action}. Your account is not allowed to do this right now.` };
        }
        if (code === 'resource-exhausted' || code === 'auth/too-many-requests') {
            return { kind: 'busy', text: `Could not ${action}. Too many requests. Wait a minute, then try again.` };
        }
        if (error && error.userMessage) return { kind: 'known', text: msg };
        return { kind: 'server', text: `Could not ${action}. Something went wrong on our side. Try again in a moment.` };
    }

    async reportError(error, action) {
        console.error(`Failed to ${action}:`, error);
        const d = this.describeError(error, action);
        if (d.kind === 'session') { this.showSessionExpired(); return d; }
        if (d.kind === 'permission') {
            const retry = await UI.confirm({
                title: 'Permission needed',
                message: `${d.text} We need a valid login to keep your data private. Logging in again usually fixes this.`,
                confirmText: 'Log in again',
                cancelText: 'Go back',
                icon: '🔒'
            });
            if (retry) { try { await authManager.signOut(); } catch (e) { /* ignore */ } window.location.replace('login.html'); }
            return d;
        }
        this.showToast(d.text, 'error');
        return d;
    }

    async needLogin(feature, reason) {
        const ok = await UI.confirm({
            title: 'Log in to continue',
            message: `To ${feature}, you need an account. ${reason} Guest data stays on this device.`,
            confirmText: 'Log in',
            cancelText: 'Not now',
            icon: '🔒'
        });
        if (ok) window.location.href = 'login.html';
    }

    requireOnline(feature) {
        if (navigator.onLine) return true;
        this.showToast(`${feature} needs internet. Reconnect and try again. Your saved test banks and notes still work offline.`, 'warning');
        return false;
    }

    // ---------- offline banner ----------
    updateOnlineState() {
        const bar = document.getElementById('offlineBanner');
        if (!bar) return;
        const offline = !navigator.onLine;
        bar.hidden = !offline;
        document.body.classList.toggle('is-offline', offline);
        if (offline) {
            bar.querySelector('.offline-text').innerHTML = this.isLoggedIn
                ? '<strong>You are offline.</strong> Showing your saved content. Studying, quizzes, and edits still work and will sync when you reconnect. Sharing, AI, and account changes need internet.'
                : '<strong>You are offline.</strong> Everything saved on this device still works. Sharing, AI, and login need internet.';
        }
    }

    setupConnectivity() {
        this.updateOnlineState();
        window.addEventListener('offline', () => this.updateOnlineState());
        window.addEventListener('online', () => {
            this.updateOnlineState();
            this.showToast(this.isLoggedIn ? 'Back online. Your changes are syncing.' : 'Back online. All features are available.', 'success');
        });
    }

    // Keep a copy on this device so the last known data can be shown when the cloud is unreachable
    mirrorKey() { return this.currentUser ? 'qm_mirror_' + this.currentUser.uid : null; }
    mirrorToDevice() {
        const key = this.mirrorKey();
        if (!key) return;
        try { localStorage.setItem(key, JSON.stringify({ banks: this.testBanks, notes: this.notes, at: Date.now() })); } catch (e) { /* storage full: ignore */ }
    }
    readMirror() {
        const key = this.mirrorKey();
        if (!key) return null;
        try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
    }

    // ---------- session expired ----------
    async showSessionExpired() {
        if (this._sessionShown) return;
        this._sessionShown = true;
        this.sessionExpired = true;
        this.autoSaveQuizProgress();
        const login = await UI.confirm({
            title: 'You were logged out',
            message: 'Your session ended, so we signed you out to keep your account safe. This can happen after a password or email change, a long break, or logging out on another device.\n\nYour data is safe. Everything you saved is stored in your account and will update here when you log back in.',
            confirmText: 'Log in again',
            cancelText: 'Stay on this page',
            icon: '🔐'
        });
        if (login) window.location.replace('login.html');
        else this.showToast('You can read your saved content, but changes will not save until you log in.', 'info');
    }

    // Themed replacement for window.confirm()
    ask(message, opts = {}) {
        const danger = opts.danger !== undefined ? opts.danger : /delete|cannot be undone|clear|discard|overwrite|permanently/i.test(message);
        return UI.confirm({
            title: opts.title || 'Please confirm',
            message: message,
            confirmText: opts.confirmText || (danger ? 'Yes, continue' : 'Yes'),
            cancelText: opts.cancelText || 'Cancel',
            danger: danger
        });
    }

    // Make sure every imported / loaded bank has the fields the app relies on
    normalizeBank(bank, key) {
        const b = (bank && typeof bank === 'object') ? bank : {};
        b.title = String(b.title || key || 'Untitled');
        b.questions = Array.isArray(b.questions) ? b.questions.filter(q => q && Array.isArray(q.options) && q.options.length === 4 && q.correct) : [];
        b.attempts = Array.isArray(b.attempts) ? b.attempts : [];
        return b;
    }

    normalizeBanks(banks) {
        const out = {};
        Object.keys(banks || {}).forEach(k => { out[k] = this.normalizeBank(banks[k], k); });
        return out;
    }

    normalizeNote(note) {
        const n = (note && typeof note === 'object') ? note : {};
        n.title = String(n.title || 'Untitled');
        n.content = typeof n.content === 'string' ? n.content : '';
        if (!n.isPDF) n.content = UI.sanitize(n.content);
        n.lastModified = n.lastModified || new Date().toISOString();
        return n;
    }

    normalizeNotes(notes) {
        const out = {};
        Object.keys(notes || {}).forEach(k => { out[k] = this.normalizeNote(notes[k]); });
        return out;
    }

    bindCardActions(card, key) {
        card.querySelectorAll('[data-act]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this[btn.dataset.act](key);
            });
        });
    }

    // ============================================
    // QUESTION PARSING
    // ============================================

    parseQuestions(text) {
        text = text.trim();
        const questions = [];
        const questionBlocks = text.split(/\n\s*\n+/);
        
        questionBlocks.forEach(block => {
            block = block.trim();
            if (!block) return;
            
            const lines = block.split('\n').map(l => l.trim()).filter(l => l);
            if (lines.length === 0) return;
            
            const firstLine = lines[0];
            // Accept: Q1:, Q1., 1:, 1.
            const questionMatch = firstLine.match(/^(?:Q)?(\d+)[:.]\s*(.+)/i);
            
            if (!questionMatch) return;
            
            const id = questionMatch[1];
            const questionText = questionMatch[2].trim();
            const options = [];
            const correctAnswers = []; // Support multiple correct answers
            
            for (let i = 1; i < lines.length; i++) {
                const line = lines[i];
                // Accept: *A., *a., A., a., *A, *a, A, a
                const optionMatch = line.match(/^(\**)([A-Da-d])\.?\s*(.+)$/i);
                
                if (optionMatch) {
                    const asterisks = optionMatch[1];
                    const letter = optionMatch[2].toUpperCase();
                    const optionText = optionMatch[3].trim();
                    
                    options.push(optionText);
                    
                    if (asterisks.length > 0) {
                        correctAnswers.push(letter);
                    }
                }
            }
            
            if (options.length === 4 && correctAnswers.length > 0) {
                questions.push({
                    id: id,
                    question: questionText,
                    options: options,
                    correct: correctAnswers.length === 1 ? correctAnswers[0] : correctAnswers,
                    isMultipleChoice: correctAnswers.length > 1
                });
            }
        });
        
        return questions;
    }

    // ============================================
    // TEST BANK MANAGEMENT
    // ============================================

    toggleQuestionsInput() {
        const bankTitle = document.getElementById('bankTitle').value.trim();
        const questionsInputGroup = document.getElementById('questionsInputGroup');
        
        if (bankTitle) {
            questionsInputGroup.style.display = 'block';
        } else {
            questionsInputGroup.style.display = 'none';
        }
    }

    // Explains exactly which questions were skipped and how to fix them
    diagnoseQuestions(text) {
        const problems = [];
        text.trim().split(/\n\s*\n+/).forEach((block) => {
            const lines = block.trim().split('\n').map(l => l.trim()).filter(Boolean);
            if (!lines.length) return;
            const m = lines[0].match(/^(?:Q)?(\d+)[:.]\s*(.+)/i);
            if (!m) { problems.push(`"${lines[0].slice(0, 28)}" needs a number first, like Q1:`); return; }
            let count = 0, correct = 0;
            lines.slice(1).forEach((line) => {
                const o = line.match(/^(\**)([A-Da-d])\.?\s*(.+)$/i);
                if (o) { count++; if (o[1]) correct++; }
            });
            if (count !== 4) problems.push(`Q${m[1]} has ${count} options. Use exactly 4 (A to D)`);
            else if (!correct) problems.push(`Q${m[1]} has no correct answer. Put * before the right letter`);
        });
        return problems;
    }

    describeFormatProblem(text) {
        const problems = this.diagnoseQuestions(text);
        if (!problems.length) return 'No questions found. Start each one with Q1:, then add options A to D, with * before the correct answer.';
        const shown = problems.slice(0, 3).join('. ');
        return `${shown}${problems.length > 3 ? `. ${problems.length - 3} more to fix` : ''}.`;
    }

    bulkAddQuestions() {
        const title = document.getElementById('bankTitle').value.trim();
        const text = document.getElementById('questionsInput').value.trim();

        if (!title) {
            this.flag('bankTitle', 'Enter a title for your test bank. Example: CCNA.');
            return;
        }

        if (!text) {
            this.flag('questionsInput', 'Paste at least one question. Follow the format shown in the box.');
            return;
        }

        this.showLoading('Parsing questions...');

        setTimeout(async () => {
            const questions = this.parseQuestions(text);
            
            if (questions.length === 0) {
                this.hideLoading();
                this.flag('questionsInput', this.describeFormatProblem(text));
                return;
            }

            if (!this.testBanks[title]) {
                this.testBanks[title] = {
                    title: title,
                    questions: [],
                    attempts: [],
                    createdAt: new Date().toISOString()
                };
            }

            questions.forEach(q => {
                this.testBanks[title].questions.push(q);
            });

            const skipped = this.diagnoseQuestions(text);
            const saved = await this.saveData();
            this.updateTestBankList();
            this.updateSelectOptions();
            this.updateAnalytics();
            
            document.getElementById('questionsInput').value = '';
            document.getElementById('bankTitle').value = '';
            document.getElementById('questionsInputGroup').style.display = 'none';
            
            this.hideLoading();
            if (saved) {
                const n = questions.length;
                const skipNote = skipped.length ? ` ${skipped.length} could not be read: ${skipped[0]}.` : '';
                this.showToast(`Saved ${n} ${n === 1 ? 'question' : 'questions'} to "${title}".${skipNote} Next, study it or take a quiz.`, skipped.length ? 'warning' : 'success', { label: 'Study now', onClick: () => this.goTo('study') });
            }
        }, 100);
    }

    updateTestBankList() {
        const list = document.getElementById('testBankList');
        if (!list) return;
        
        list.innerHTML = '';

        Object.keys(this.testBanks).forEach(key => {
            const bank = this.testBanks[key];
            const card = document.createElement('div');
            card.className = 'test-bank-card';
            
            let avgScore = 'N/A';
            if (bank.attempts.length > 0) {
                const avg = bank.attempts.reduce((sum, att) => sum + parseFloat(att.percentage), 0) / bank.attempts.length;
                avgScore = avg.toFixed(1) + '%';
            }
            
            // Get last 3 attempts
            const last4Attempts = bank.attempts.slice(-3).reverse();
            let attemptsHTML = '';
            if (last4Attempts.length > 0) {
                attemptsHTML = last4Attempts.map((attempt, index) => {
                    const attemptNumber = bank.attempts.length - index;
                    const date = new Date(attempt.date).toLocaleDateString();
                    const percentage = parseFloat(attempt.percentage);
                    
                    // Determine color based on percentage
                    const color = percentage >= 80 ? '#28a745' : percentage >= 60 ? '#ffc107' : '#dc3545';
                    
                    // Determine icon based on percentage
                    let icon;
                    if (percentage <= 40) {
                        icon = '📚';
                    } else if (percentage <= 70) {
                        icon = '💪';
                    } else if (percentage <= 85) {
                        icon = '🎯';
                    } else {
                        icon = '🎉';
                    }
                    
                    return `
                        <div style="display: flex; justify-content: space-between; align-items: center; margin: 6px 0; font-size: 0.85em;">
                            <span>${icon} Attempt ${attemptNumber} (${date}):</span>
                            <span style="font-weight: bold; color: ${color};">${attempt.score}/${attempt.total || bank.questions.length} (${percentage}%)</span>
                        </div>
                    `;
                }).join('');
                // Add # Attempts and Avg in a justified row with smaller font
                attemptsHTML += `
                    <div style="display: flex; justify-content: space-between; align-items: center; margin: 10px 0 6px 0; font-weight: bold; border-top: 1px solid var(--border); padding-top: 8px; font-size: 0.85em;">
                        <span>📊 ${bank.attempts.length} Attempts</span>
                        <span>⭐ Avg: ${avgScore}</span>
                    </div>
                `;
            } else {
                attemptsHTML = '<p style="margin: 6px 0; font-size: 0.85em; color: var(--text-muted); font-style: italic;">No attempts yet</p>';
                attemptsHTML += `
                    <div style="display: flex; justify-content: space-between; align-items: center; margin: 10px 0 6px 0; font-weight: bold; border-top: 1px solid var(--border); padding-top: 8px; font-size: 0.85em;">
                        <span>📊 ${bank.attempts.length} Attempts</span>
                        <span>⭐ Avg: ${avgScore}</span>
                    </div>
                `;
            }

            // Format creation date
            const createdDate = bank.createdAt ? new Date(bank.createdAt) : new Date();
            const formattedDate = `${String(createdDate.getMonth() + 1).padStart(2, '0')}/${String(createdDate.getDate()).padStart(2, '0')}/${createdDate.getFullYear()}`;
            const formattedTime = `${String(createdDate.getHours()).padStart(2, '0')}:${String(createdDate.getMinutes()).padStart(2, '0')}:${String(createdDate.getSeconds()).padStart(2, '0')}`;
            
            // Format edited date if exists
            let editedHTML = '';
            if (bank.editedAt) {
                const editedDate = new Date(bank.editedAt);
                const editedFormattedDate = `${String(editedDate.getMonth() + 1).padStart(2, '0')}/${String(editedDate.getDate()).padStart(2, '0')}/${editedDate.getFullYear()}`;
                const editedFormattedTime = `${String(editedDate.getHours()).padStart(2, '0')}:${String(editedDate.getMinutes()).padStart(2, '0')}:${String(editedDate.getSeconds()).padStart(2, '0')}`;
                editedHTML = `<p style="margin: 3px 0; font-size: 0.8em; color: var(--text-muted); font-style: italic;">Edited: ${editedFormattedDate} | ${editedFormattedTime}</p>`;
            }
            
            card.innerHTML = `
                <h3 style="margin-bottom: 15px;">${UI.esc(bank.title)}</h3>
                
                <!-- Default Content (shown initially) -->
                <div class="bank-default-content">
                    <div style="display: flex; justify-content: space-between; align-items: start; gap: 15px;">
                        <div class="bank-info-section" style="flex: 1;">
                            <p style="margin: 3px 0;">📝 ${bank.questions.length} ${bank.questions.length === 1 ? 'question' : 'questions'}</p>
                            <p style="margin: 3px 0; font-size: 0.8em; color: var(--text-muted); font-style: italic;">Created: ${formattedDate} | ${formattedTime}</p>
                            ${editedHTML}
                        </div>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; flex-shrink: 0;">
                            <button data-act="viewBank" title="View" style="background: #28a745; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em;">👁️</button>
                            <button data-act="editBank" title="Edit" style="background: #17a2b8; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em;">✏️</button>
                            <button data-act="shareSingleBank" title="Share" style="background: #667eea; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em;">🔗</button>
                            <button data-act="deleteBank" title="Delete" style="background: #dc3545; border: none; color: white; width: 36px; height: 36px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.3s; font-size: 1.1em;">🗑️</button>
                        </div>
                    </div>
                </div>
                
                <!-- Recent Attempts (hidden initially) -->
                <div class="recent-attempts-toggle" style="display: none;">
                    ${attemptsHTML}
                </div>
            `;

            this.bindCardActions(card, key);

            // Toggle on click (works on both desktop and mobile)
            card.addEventListener('click', (e) => {
                // Don't toggle if clicking a button
                if (e.target.tagName === 'BUTTON' || e.target.closest('button')) {
                    return;
                }
                
                const defaultContent = card.querySelector('.bank-default-content');
                const recentAttempts = card.querySelector('.recent-attempts-toggle');
                
                if (defaultContent.style.display === 'none') {
                    // Show default, hide attempts
                    defaultContent.style.display = 'block';
                    recentAttempts.style.display = 'none';
                } else {
                    // Hide default, show attempts
                    defaultContent.style.display = 'none';
                    recentAttempts.style.display = 'block';
                }
            });

            list.appendChild(card);
        });

        if (Object.keys(this.testBanks).length === 0) {
            list.innerHTML = this.emptyState({ icon: '📚', title: 'No test banks yet', text: 'A test bank holds the questions you study and quiz on. Create one to get started.', label: 'Create a test bank', onclick: "app.goTo('manage','bankTitle')" });
        }
    }

    async deleteBank(key) {
        const confirmed = await this.ask(`Are you sure you want to delete "${key}"? This cannot be undone.`);
        if (confirmed) {
            delete this.testBanks[key];
            this.saveData();
            this.updateTestBankList();
            this.updateSelectOptions();
            this.showToast('Test bank deleted.', 'info');
        }
    }

    viewBank(key) {
        this.currentViewKey = key;
        const bank = this.testBanks[key];
        
        document.getElementById('viewBankTitle').textContent = bank.title;
        document.getElementById('viewSearchInput').value = '';
        
        this.renderViewQuestions(bank.questions);
        
        document.getElementById('viewModal').classList.add('active');
        document.body.classList.add('modal-open');
    }

    renderViewQuestions(questions) {
        const questionsList = document.getElementById('viewQuestionsList');
        const noResults = document.getElementById('viewNoResults');
        
        questionsList.innerHTML = '';
        
        if (questions.length === 0) {
            noResults.style.display = 'block';
            questionsList.style.display = 'none';
            return;
        }
        
        noResults.style.display = 'none';
        questionsList.style.display = 'block';
        
        questions.forEach((q, index) => {
            const questionDiv = document.createElement('div');
            questionDiv.style.cssText = 'background: var(--surface-2); padding: 15px; margin: 10px 0; border-radius: 8px; border-left: 4px solid #28a745;';
            questionDiv.className = 'view-question-item';
            questionDiv.setAttribute('data-question-index', index);
            const correctAnswers = Array.isArray(q.correct) ? q.correct : [q.correct];
            questionDiv.innerHTML = `
                <strong>Q${index + 1}:</strong> ${UI.esc(q.question)}
                ${q.isMultipleChoice ? '<span style="color: var(--accent); font-size: 0.9em; margin-left: 10px;">(Multiple Answers)</span>' : ''}
                <div style="margin-top: 10px;">
                    ${q.options.map((opt, i) => {
                        const letter = String.fromCharCode(65 + i);
                        const isCorrect = correctAnswers.includes(letter);
                        return `<div style="padding: 5px; color: ${isCorrect ? '#28a745' : '#6c757d'}; font-weight: ${isCorrect ? 'bold' : 'normal'};">
                            ${isCorrect ? '✓' : '•'} ${letter}. ${UI.esc(opt)}
                        </div>`;
                    }).join('')}
                </div>
            `;
            questionsList.appendChild(questionDiv);
        });
    }

    filterViewQuestions() {
        const searchTerm = document.getElementById('viewSearchInput').value.toLowerCase().trim();
        const bank = this.testBanks[this.currentViewKey];
        
        if (!searchTerm) {
            this.renderViewQuestions(bank.questions);
            return;
        }
        
        const filteredQuestions = bank.questions.filter((q, index) => {
            if (q.question.toLowerCase().includes(searchTerm)) return true;
            if (q.options.some(opt => opt.toLowerCase().includes(searchTerm))) return true;
            if (String(index + 1).includes(searchTerm)) return true;
            return false;
        });
        
        this.renderViewQuestions(filteredQuestions);
    }

    closeViewModal() {
        document.getElementById('viewModal').classList.remove('active');
        document.body.classList.remove('modal-open');
    }

    editBank(key) {
        this.currentEditingBank = key;
        const bank = this.testBanks[key];
        
        // Store original state for comparison
        this.originalBankState = {
            title: bank.title,
            questions: JSON.parse(JSON.stringify(bank.questions))
        };
        
        document.getElementById('editBankTitle').textContent = bank.title;
        document.getElementById('editBankName').value = bank.title;
        document.getElementById('editQuestionsInput').value = '';
        document.getElementById('editSearchInput').value = '';
        
        this.renderEditQuestions();
        this.updateSaveButton();

        // Add event listener for title changes
        setTimeout(() => {
            const titleInput = document.getElementById('editBankName');
            const questionsInput = document.getElementById('editQuestionsInput');
            
            titleInput.addEventListener('input', () => this.updateSaveButton());
            questionsInput.addEventListener('input', () => this.updateSaveButton());
        }, 100);
        
        document.getElementById('editModal').classList.add('active');
        document.body.classList.add('modal-open');
    }

    handleEditQuestionsInputChange() {
        const editQuestionsInput = document.getElementById('editQuestionsInput').value.trim();
        const saveBtn = document.getElementById('saveChangesBtn');
        
        if (editQuestionsInput && saveBtn) {
            // Disable save button if there's text in paste questions
            saveBtn.disabled = true;
            saveBtn.style.opacity = '0.5';
            saveBtn.style.cursor = 'not-allowed';
            saveBtn.title = 'Please click "Add These Questions" first';
        } else if (!editQuestionsInput && saveBtn && this.initialEditState) {
            // Re-enable based on normal change tracking
            this.trackEditChanges();
        }
    }

    renderEditQuestions(filteredIndices = null) {
        const bank = this.testBanks[this.currentEditingBank];
        const questionsList = document.getElementById('editQuestionsList');
        const noResults = document.getElementById('editNoResults');
        
        questionsList.innerHTML = '';
        
        const indicesToRender = filteredIndices !== null ? filteredIndices : 
            bank.questions.map((_, i) => i);
        
        if (indicesToRender.length === 0) {
            noResults.style.display = 'block';
            questionsList.style.display = 'none';
            return;
        }
        
        noResults.style.display = 'none';
        questionsList.style.display = 'block';
        
        indicesToRender.forEach(index => {
            const q = bank.questions[index];
            const questionDiv = document.createElement('div');
            questionDiv.id = `question-${index}`;
            questionDiv.className = 'edit-question-item';
            questionDiv.style.cssText = 'background: var(--surface-2); padding: 15px; margin: 10px 0; border-radius: 8px; border-left: 4px solid #667eea;';
            questionDiv.innerHTML = `
                <div style="margin-bottom: 10px; display: flex; align-items: start; gap: 8px;">
                    <strong style="font-size: 1em; flex-shrink: 0; padding-top: 8px;">Q${index + 1}:</strong>
                    <textarea style="flex: 1; padding: 8px; resize: none; font-family: inherit; font-size: 1em;" id="q-text-${index}">${UI.esc(q.question)}</textarea>
                </div>
                <div style="margin-top: 10px;">
                    ${q.isMultipleChoice ? '<span style="color: var(--accent); font-size: 0.85em; margin-bottom: 5px; display: block;">(Multiple Answers)</span>' : ''}
                    ${q.options.map((opt, i) => {
                        const letter = String.fromCharCode(65 + i);
                        const correctAnswers = Array.isArray(q.correct) ? q.correct : [q.correct];
                        const isCorrect = correctAnswers.includes(letter);
                        const inputType = q.isMultipleChoice ? 'checkbox' : 'radio';
                        const inputName = q.isMultipleChoice ? `correct-check-${index}-${i}` : `correct-${index}`;
                        return `
                            <div style="display: flex; align-items: center; margin: 5px 0;">
                                <input type="${inputType}" name="${inputName}" value="${letter}" ${isCorrect ? 'checked' : ''} style="margin-right: 10px;" onchange="app.updateSaveButton()">
                                <strong>${letter}.</strong>
                                <input type="text" value="${UI.esc(opt)}" id="q-opt-${index}-${i}" style="flex: 1; margin-left: 10px; padding: 5px;">
                            </div>
                        `;
                    }).join('')}
                </div>
                <div class="edit-question-buttons-container" style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px; gap: 10px;">
                    <button class="btn btn-danger edit-question-delete-btn" onclick="app.deleteQuestion(${index})" 
                            style="padding: 6px 12px; min-width: auto; font-size: 0.9em;">
                        🗑️<span class="desktop-delete-text"> Delete Question</span><span class="mobile-delete-icon" style="display: none;"></span>
                    </button>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn ${q.isMultipleChoice ? 'btn-primary' : 'btn-secondary'}" 
                                onclick="app.toggleAnswerType(${index}, true)" 
                                id="multipleBtn-${index}"
                                style="padding: 6px 12px; min-width: auto; font-size: 0.85em;">
                            ☑️ Multiple
                        </button>
                        <button class="btn ${!q.isMultipleChoice ? 'btn-primary' : 'btn-secondary'}" 
                                onclick="app.toggleAnswerType(${index}, false)" 
                                id="singleBtn-${index}"
                                style="padding: 6px 12px; min-width: auto; font-size: 0.85em;">
                            ⭕ Single
                        </button>
                    </div>
                </div>
            `;
            
            questionsList.appendChild(questionDiv);
            
            // Add event listeners for change detection
            const qTextarea = questionDiv.querySelector(`#q-text-${index}`);
            if (qTextarea) {
                qTextarea.addEventListener('input', () => this.updateSaveButton());
            }

            for (let i = 0; i < 4; i++) {
                const optInput = questionDiv.querySelector(`#q-opt-${index}-${i}`);
                if (optInput) {
                    optInput.addEventListener('input', () => this.updateSaveButton());
                }
            }

            const radios = questionDiv.querySelectorAll(`input[name="correct-${index}"]`);
            radios.forEach(radio => {
                radio.addEventListener('change', () => this.updateSaveButton());
            });
        });
    }

    toggleAnswerType(index, isMultiple) {
        const bank = this.testBanks[this.currentEditingBank];
        const question = bank.questions[index];
        
        // Update question type
        question.isMultipleChoice = isMultiple;
        
        // Update correct answers
        if (isMultiple) {
            // Convert to array if single answer
            if (!Array.isArray(question.correct)) {
                question.correct = [question.correct];
            }
        } else {
            // Convert to single answer if multiple
            if (Array.isArray(question.correct)) {
                question.correct = question.correct[0] || 'A';
            }
        }
        
        // Preserve search filter
        const searchInput = document.getElementById('editSearchInput');
        const searchTerm = searchInput ? searchInput.value.toLowerCase().trim() : '';
        
        // Re-render while preserving filter
        if (searchTerm) {
            this.filterEditQuestions();
        } else {
            this.renderEditQuestions();
        }
        this.updateSaveButton();
    }

    updateSaveButton() {
        const saveBtn = document.querySelector('#editModal .btn-success');
        if (!saveBtn || !this.currentEditingBank) return;
        
        const newTitle = document.getElementById('editBankName').value.trim();
        const hasNewQuestions = document.getElementById('editQuestionsInput').value.trim().length > 0;
        
        // Check if title changed
        const titleChanged = newTitle !== this.originalBankState.title;
        
        // Check if any questions were modified
        const bank = this.testBanks[this.currentEditingBank];
        let questionsChanged = bank.questions.length !== this.originalBankState.questions.length;
        
        if (!questionsChanged) {
            for (let i = 0; i < bank.questions.length; i++) {
                const qTextarea = document.getElementById(`q-text-${i}`);
                if (qTextarea && qTextarea.value !== this.originalBankState.questions[i].question) {
                    questionsChanged = true;
                    break;
                }
                
                for (let j = 0; j < 4; j++) {
                    const optInput = document.getElementById(`q-opt-${i}-${j}`);
                    if (optInput && optInput.value !== this.originalBankState.questions[i].options[j]) {
                        questionsChanged = true;
                        break;
                    }
                }
                
                // Check correct answer (handle both single and multiple)
                const currentQ = bank.questions[i];
                const originalQ = this.originalBankState.questions[i];
                
                if (currentQ.isMultipleChoice) {
                    const checkedBoxes = document.querySelectorAll(`input[name^="correct-check-${i}-"]:checked`);
                    const currentCorrect = Array.from(checkedBoxes).map(cb => cb.value).sort().join(',');
                    const originalCorrect = (Array.isArray(originalQ.correct) ? originalQ.correct : [originalQ.correct]).sort().join(',');
                    
                    if (currentCorrect !== originalCorrect) {
                        questionsChanged = true;
                        break;
                    }
                } else {
                    const correctRadio = document.querySelector(`input[name="correct-${i}"]:checked`);
                    const originalCorrect = Array.isArray(originalQ.correct) ? originalQ.correct[0] : originalQ.correct;
                    
                    if (correctRadio && correctRadio.value !== originalCorrect) {
                        questionsChanged = true;
                        break;
                    }
                }
                
                // Check if answer type changed
                if (currentQ.isMultipleChoice !== originalQ.isMultipleChoice) {
                    questionsChanged = true;
                    break;
                }
            }
        }
        
        // Enable button only if something changed
        if (titleChanged || questionsChanged || hasNewQuestions) {
            saveBtn.disabled = false;
            saveBtn.style.opacity = '1';
            saveBtn.style.cursor = 'pointer';
        } else {
            saveBtn.disabled = true;
            saveBtn.style.opacity = '0.5';
            saveBtn.style.cursor = 'not-allowed';
        }
    }
    
    filterEditQuestions() {
        const searchTerm = document.getElementById('editSearchInput').value.toLowerCase().trim();
        const bank = this.testBanks[this.currentEditingBank];
        
        if (!searchTerm) {
            this.renderEditQuestions();
            return;
        }
        
        const filteredIndices = [];
        bank.questions.forEach((q, index) => {
            if (q.question.toLowerCase().includes(searchTerm)) {
                filteredIndices.push(index);
                return;
            }
            if (q.options.some(opt => opt.toLowerCase().includes(searchTerm))) {
                filteredIndices.push(index);
                return;
            }
            if (String(index + 1).includes(searchTerm)) {
                filteredIndices.push(index);
            }
        });
        
        this.renderEditQuestions(filteredIndices);
    }

    async addQuestionsToBank() {
        const text = document.getElementById('editQuestionsInput').value.trim();
        
        if (!text) {
            this.flag('editQuestionsInput', 'Paste at least one question. Use Q1:, options A to D, and * on the correct answer.');
            return;
        }

        this.showLoading('Adding questions...');

        setTimeout(async () => {
            const questions = this.parseQuestions(text);
            
            if (questions.length === 0) {
                this.hideLoading();
                this.flag('editQuestionsInput', this.describeFormatProblem(text));
                return;
            }

            // Check for duplicates
            const existingQuestions = this.testBanks[this.currentEditingBank].questions;
            const duplicates = [];
            const newQuestions = [];

            questions.forEach(newQ => {
                const isDuplicate = existingQuestions.some(existingQ => {
                    return existingQ.question.trim().toLowerCase() === newQ.question.trim().toLowerCase() &&
                        JSON.stringify(existingQ.options) === JSON.stringify(newQ.options);
                });

                if (isDuplicate) {
                    duplicates.push(newQ);
                } else {
                    newQuestions.push(newQ);
                }
            });

            if (duplicates.length > 0) {
                this.hideLoading();
                const overwrite = await this.ask(`Found ${duplicates.length} duplicate question(s). Do you want to overwrite them?\n\nClick OK to overwrite, Cancel to discard duplicates.`);
                
                if (overwrite) {
                    // Remove old duplicates and add all questions
                    duplicates.forEach(dupQ => {
                        const index = existingQuestions.findIndex(existingQ => 
                            existingQ.question.trim().toLowerCase() === dupQ.question.trim().toLowerCase()
                        );
                        if (index !== -1) {
                            existingQuestions.splice(index, 1);
                        }
                    });
                    questions.forEach(q => existingQuestions.push(q));
                    this.testBanks[this.currentEditingBank].editedAt = new Date().toISOString();
                    this.saveData();
                    document.getElementById('editQuestionsInput').value = '';
                    this.renderEditQuestions();
                    this.showToast(`Added ${questions.length} questions. ${duplicates.length} duplicates were replaced.`, 'success');
                } else {
                    // Add only new questions
                    newQuestions.forEach(q => existingQuestions.push(q));
                    this.testBanks[this.currentEditingBank].editedAt = new Date().toISOString();
                    this.saveData();
                    document.getElementById('editQuestionsInput').value = '';
                    this.renderEditQuestions();
                    this.showToast(`Added ${newQuestions.length} new questions. ${duplicates.length} duplicates were skipped.`, 'info');
                }
            } else {
                questions.forEach(q => existingQuestions.push(q));
                this.testBanks[this.currentEditingBank].editedAt = new Date().toISOString();
                this.saveData();
                document.getElementById('editQuestionsInput').value = '';
                this.renderEditQuestions();
                this.hideLoading();
                this.showToast(`Added ${questions.length} questions to this test bank.`, 'success');
            }
        }, 100);
    }

    async deleteQuestion(index) {
        const confirmed = await this.ask('Are you sure you want to delete this question?');
        if (confirmed) {
            this.testBanks[this.currentEditingBank].questions.splice(index, 1);
            this.testBanks[this.currentEditingBank].editedAt = new Date().toISOString();
            this.saveData();
            this.renderEditQuestions();
            this.updateTestBankList();
            this.showToast('Question deleted.', 'info');
        }
    }

    saveEditedBank() {
        const newName = document.getElementById('editBankName').value.trim();
        
        if (!newName) {
            this.flag('editBankName', 'Enter a name for this test bank.');
            return;
        }
        
        const oldName = this.currentEditingBank;
        const bank = this.testBanks[oldName];
        
        // FIRST: Save all currently visible questions' data
        bank.questions.forEach((q, index) => {
            const questionElement = document.getElementById(`question-${index}`);
            
            // Only update if the question element exists in DOM
            if (questionElement) {
                const questionText = document.getElementById(`q-text-${index}`);
                if (questionText) {
                    q.question = questionText.value;
                }
                
                const options = [];
                for (let i = 0; i < 4; i++) {
                    const optInput = document.getElementById(`q-opt-${index}-${i}`);
                    if (optInput) {
                        options.push(optInput.value);
                    }
                }
                
                if (options.length > 0) {
                    q.options = options;
                }
                
                if (q.isMultipleChoice) {
                    const checkedBoxes = document.querySelectorAll(`input[name^="correct-check-${index}-"]:checked`);
                    if (checkedBoxes.length > 0) {
                        q.correct = Array.from(checkedBoxes).map(cb => cb.value);
                        q.isMultipleChoice = q.correct.length > 1;
                    }
                } else {
                    const correctRadio = document.querySelector(`input[name="correct-${index}"]:checked`);
                    if (correctRadio) {
                        q.correct = correctRadio.value;
                        q.isMultipleChoice = false;
                    }
                }
            }
        });
        
        // THEN: Check if filter is active and needs clearing
        const searchInput = document.getElementById('editSearchInput');
        const hasFilter = searchInput && searchInput.value.trim() !== '';
        
        if (hasFilter) {
            // Clear filter and re-render to show all questions
            searchInput.value = '';
            this.renderEditQuestions();
            
            // Now save any remaining questions that weren't visible before
            bank.questions.forEach((q, index) => {
                const questionElement = document.getElementById(`question-${index}`);
                
                if (questionElement) {
                    const questionText = document.getElementById(`q-text-${index}`);
                    if (questionText) {
                        q.question = questionText.value;
                    }
                    
                    const options = [];
                    for (let i = 0; i < 4; i++) {
                        const optInput = document.getElementById(`q-opt-${index}-${i}`);
                        if (optInput) {
                            options.push(optInput.value);
                        }
                    }
                    
                    if (options.length > 0) {
                        q.options = options;
                    }
                    
                    if (q.isMultipleChoice) {
                        const checkedBoxes = document.querySelectorAll(`input[name^="correct-check-${index}-"]:checked`);
                        if (checkedBoxes.length > 0) {
                            q.correct = Array.from(checkedBoxes).map(cb => cb.value);
                            q.isMultipleChoice = q.correct.length > 1;
                        }
                    } else {
                        const correctRadio = document.querySelector(`input[name="correct-${index}"]:checked`);
                        if (correctRadio) {
                            q.correct = correctRadio.value;
                            q.isMultipleChoice = false;
                        }
                    }
                }
            });
        }
        
        if (newName !== oldName) {
            bank.title = newName;
            this.testBanks[newName] = bank;
            delete this.testBanks[oldName];
        }
        
        // Set edited timestamp
        bank.editedAt = new Date().toISOString();
        
        this.saveData();
        this.updateTestBankList();
        this.updateSelectOptions();
        this.closeEditModal();
        
        this.showToast('Test bank updated. Your changes are saved.', 'success');
    }

    async closeEditModal() {
        // Check if there are unsaved changes
        const saveBtn = document.querySelector('#editModal .btn-success');
        if (saveBtn && !saveBtn.disabled) {
            // There are unsaved changes
            const confirmClose = await this.ask('There are unsaved changes. Are you sure you want to cancel without saving?');
            if (!confirmClose) {
                return; // Don't close the modal
            }
        }
        
        document.getElementById('editModal').classList.remove('active');
        document.body.classList.remove('modal-open');
        this.currentEditingBank = null;
    }

    // ============================================
    // IMPORT/EXPORT
    // ============================================

    async exportAllData() {
        if (Object.keys(this.testBanks).length === 0) {
            this.showToast('Nothing to export yet. Create a test bank first.', 'warning');
            return;
        }

        if (!await this.ask('Export all test banks as JSON file?')) {
            return;
        }

        const dataStr = JSON.stringify(this.testBanks, null, 2);
        const dataBlob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(dataBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `quiz-master-backup-${new Date().toISOString().split('T')[0]}.json`;
        link.click();
        URL.revokeObjectURL(url);

        this.showToast('Test banks exported. Check your downloads folder.', 'success');
    }

    showExportAllModal() {
        document.getElementById('exportAllModal').classList.add('active');
        document.body.classList.add('modal-open');
    }

    closeExportAllModal() {
        document.getElementById('exportAllModal').classList.remove('active');
        document.body.classList.remove('modal-open');
    }

    exportAllAsJSON() {
        this.exportAllData(); // Use existing function
        this.closeExportAllModal();
    }

    async exportAllAsPDF() {
        if (Object.keys(this.testBanks).length === 0) {
            this.showToast('Nothing to export yet. Create a test bank first.', 'warning');
            return;
        }

        this.showLoading('Generating PDF with all test banks...');
        this.closeExportAllModal();
        
        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            
            let yPos = 20;
            const pageHeight = doc.internal.pageSize.height;
            const margin = 20;
            const maxWidth = 170;
            let isFirstBank = true;
            
            Object.values(this.testBanks).forEach(bank => {
                // Add new page for each bank (except first)
                if (!isFirstBank) {
                    doc.addPage();
                    yPos = 20;
                }
                isFirstBank = false;
                
                // Bank Title
                doc.setFontSize(18);
                doc.setTextColor(102, 126, 234);
                doc.text(bank.title, margin, yPos);
                yPos += 8;
                
                // Metadata
                doc.setFontSize(9);
                doc.setTextColor(108, 117, 125);
                doc.text(`Questions: ${bank.questions.length}`, margin, yPos);
                yPos += 10;
                
                // Line separator
                doc.setDrawColor(102, 126, 234);
                doc.setLineWidth(0.5);
                doc.line(margin, yPos, 190, yPos);
                yPos += 8;
                
                // Questions
                bank.questions.forEach((q, index) => {
                    // Check if we need a new page
                    if (yPos > pageHeight - 60) {
                        doc.addPage();
                        yPos = 20;
                    }
                    
                    // Question
                    doc.setFontSize(10);
                    doc.setTextColor(0, 0, 0);
                    doc.setFont(undefined, 'bold');
                    const questionLines = doc.splitTextToSize(`Q${index + 1}: ${UI.esc(q.question)}`, maxWidth);
                    doc.text(questionLines, margin, yPos);
                    yPos += questionLines.length * 5 + 3;
                    
                    // Options
                    doc.setFont(undefined, 'normal');
                    doc.setFontSize(9);
                    q.options.forEach((opt, i) => {
                        const letter = String.fromCharCode(65 + i);
                        const isCorrect = letter === q.correct;
                        
                        if (isCorrect) {
                            doc.setTextColor(40, 167, 69);
                            doc.setFont(undefined, 'bold');
                        } else {
                            doc.setTextColor(0, 0, 0);
                            doc.setFont(undefined, 'normal');
                        }
                        
                        const optionLines = doc.splitTextToSize(`${letter}. ${UI.esc(opt)}`, maxWidth - 5);
                        doc.text(optionLines, margin + 5, yPos);
                        yPos += optionLines.length * 4.5 + 1;
                    });
                    
                    yPos += 6;
                });
            });
            
            // Footer on all pages
            const totalPages = doc.internal.getNumberOfPages();
            for (let i = 1; i <= totalPages; i++) {
                doc.setPage(i);
                doc.setFontSize(8);
                doc.setTextColor(150);
                doc.text(`Page ${i} of ${totalPages}`, 105, pageHeight - 10, { align: 'center' });
                doc.text('Generated by QuizMaster', 105, pageHeight - 5, { align: 'center' });
            }
            
            // Save
            doc.save(`QuizMaster-All-Banks-${new Date().toISOString().split('T')[0]}.pdf`);
            
            this.hideLoading();
            this.showToast('PDF created. Check your downloads folder.', 'success');
        } catch (error) {
            this.hideLoading();
            console.error('PDF export error:', error);
            this.showToast('Could not create the PDF. The PDF tool did not load. Check your connection, reload, and try again.', 'error');
        }
    }

    showImportModal() {
        document.getElementById('importModal').classList.add('active');
        document.body.classList.add('modal-open');
        document.getElementById('importCodeInput').value = '';
    }

    closeImportModal() {
        document.getElementById('importModal').classList.remove('active');
        document.body.classList.remove('modal-open');
    }

    async importData(event) {
        const file = event.target.files[0];
        if (!file) return;

        this.showLoading('Importing data...');

        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const importedData = JSON.parse(e.target.result);
                if (!importedData || typeof importedData !== 'object' || Array.isArray(importedData)) throw new Error('bad file');
                
                let importCount = 0;
                for (const key of Object.keys(importedData)) {
                    if (this.testBanks[key]) {
                        if (await this.ask(`Test bank "${key}" already exists. Overwrite?`)) {
                            this.testBanks[key] = this.normalizeBank(importedData[key], key);
                            importCount++;
                        }
                    } else {
                        this.testBanks[key] = this.normalizeBank(importedData[key], key);
                        importCount++;
                    }
                }

                this.saveData();
                this.updateTestBankList();
                this.updateSelectOptions();
                
                this.hideLoading();
                this.showToast(`Imported ${importCount} test ${importCount === 1 ? 'bank' : 'banks'}. Find ${importCount === 1 ? 'it' : 'them'} in Your Test Banks.`, 'success');
            } catch (error) {
                this.hideLoading();
                this.showToast('That file could not be read. Choose a JSON file exported from QuizMaster.', 'error');
                console.error('Import error:', error);
            }
        };
        reader.readAsText(file);

        event.target.value = '';
    }

    generateShareCode(data) {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
        let code = '';
        for (let i = 0; i < 32; i++) {
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        
        const shareData = {
            code: code,
            data: data,
            timestamp: new Date().toISOString()
        };
        
        localStorage.setItem(`share_${code}`, JSON.stringify(shareData));
        return code;
    }

    async shareSingleBank(key) {
        if (!this.requireOnline('Sharing')) return;
        if (!this.isLoggedIn) {
            this.needLogin('share test banks', 'Share links are stored online, so they need an account. Links expire after 1 hour.');
            return;
        }
        
        this.currentShareKey = key;
        const singleBankData = {};
        singleBankData[key] = this.testBanks[key];
        
        this.showLoading('Creating share link...');
        
        try {
            const shareCode = await dbManager.createShareCode(key, singleBankData);
            const shareLink = `QM-${shareCode}`;
            
            document.getElementById('shareCodeOutput').value = shareLink;
            document.getElementById('shareModalTitle').textContent = `Share: ${this.testBanks[key].title}`;
            document.getElementById('shareModal').classList.add('active');
            document.body.classList.add('modal-open');
            
            this.hideLoading();
        } catch (error) {
            this.hideLoading();
            console.error('Share error:', error);
            this.reportError(error, 'create the share link');
        }
    }

    exportSingleBank() {
        const key = this.currentShareKey;
        if (!key) return;
        
        // Check if it's a note or test bank
        if (this.notes[key]) {
            // Export note as JSON
            const singleNoteData = {};
            singleNoteData[key] = this.notes[key];
            
            const dataStr = JSON.stringify(singleNoteData, null, 2);
            const dataBlob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(dataBlob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${this.notes[key].title.replace(/[^a-z0-9]/gi, '_')}-${new Date().toISOString().split('T')[0]}.json`;
            link.click();
            URL.revokeObjectURL(url);
            
            this.showToast('Note exported. Check your downloads folder.', 'success');
        } else if (this.testBanks[key]) {
            // Export test bank as JSON
            const singleBankData = {};
            singleBankData[key] = this.testBanks[key];
            
            const dataStr = JSON.stringify(singleBankData, null, 2);
            const dataBlob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(dataBlob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${key.replace(/[^a-z0-9]/gi, '_')}-${new Date().toISOString().split('T')[0]}.json`;
            link.click();
            URL.revokeObjectURL(url);
            
            this.showToast('Test bank exported. Check your downloads folder.', 'success');
        }
    }

    async exportSingleBankPDF() {
        const key = this.currentShareKey;
        if (!key) return;
        
        this.showLoading('Generating PDF...');
        
        try {
            // Check if it's a note
            if (this.notes[key]) {
                const note = this.notes[key];
                
                // Export note as PDF using html2pdf (same as exportNoteToPDF)
                const tempDiv = document.createElement('div');
                
                const htmlContent = `
                    <div style="font-family: Arial, sans-serif; color: #000000; background: #ffffff;">
                        <h2 style="color: var(--accent); margin: 0 0 15px 0; font-size: 20pt; border-bottom: 1px solid #eee; padding-bottom: 5px;">${note.title}</h2>
                        <div style="font-size: 12pt; line-height: 1.5; color: #000000;">
                            ${note.content}
                        </div>
                    </div>
                `;
                
                tempDiv.innerHTML = htmlContent;
                
                const style = document.createElement('style');
                style.textContent = `
                    * { box-sizing: border-box; }
                    body { margin: 0; padding: 0; }
                    p { margin: 0 0 10px 0 !important; }
                    ul, ol { margin: 5px 0 !important; padding-left: 25px !important; }
                    li { margin: 2px 0 !important; }
                    h1, h2, h3, h4, h5, h6 { margin-top: 0 !important; }
                `;
                tempDiv.appendChild(style);

                const opt = {
                    margin: [25.4, 25.4, 25.4, 25.4],
                    filename: `${note.title.replace(/[^a-z0-9]/gi, '_')}.pdf`,
                    image: { type: 'jpeg', quality: 0.98 },
                    html2canvas: { 
                        scale: 2, 
                        useCORS: true,
                        logging: false,
                        backgroundColor: '#ffffff'
                    },
                    jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' }
                };

                await html2pdf().set(opt).from(tempDiv).save();
                
                this.hideLoading();
                this.showToast('PDF created. Check your downloads folder.', 'success');
                
            } else if (this.testBanks[key]) {
                // Export test bank as PDF using jsPDF
                const bank = this.testBanks[key];
                
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF();
                
                let yPos = 20;
                const pageHeight = doc.internal.pageSize.height;
                const margin = 20;
                const maxWidth = 170;
                
                // Title
                doc.setFontSize(20);
                doc.setTextColor(102, 126, 234);
                doc.text(bank.title, margin, yPos);
                yPos += 10;
                
                // Metadata
                doc.setFontSize(10);
                doc.setTextColor(108, 117, 125);
                doc.text(`Total Questions: ${bank.questions.length}`, margin, yPos);
                yPos += 6;
                doc.text(`Generated: ${new Date().toLocaleDateString()}`, margin, yPos);
                yPos += 10;
                
                // Line separator
                doc.setDrawColor(102, 126, 234);
                doc.setLineWidth(0.5);
                doc.line(margin, yPos, 190, yPos);
                yPos += 10;
                
                // Questions
                bank.questions.forEach((q, index) => {
                    // Check if we need a new page
                    if (yPos > pageHeight - 60) {
                        doc.addPage();
                        yPos = 20;
                    }
                    
                    // Question number and text
                    doc.setFontSize(11);
                    doc.setTextColor(0, 0, 0);
                    doc.setFont(undefined, 'bold');
                    const questionLines = doc.splitTextToSize(`Q${index + 1}: ${UI.esc(q.question)}`, maxWidth);
                    doc.text(questionLines, margin, yPos);
                    yPos += questionLines.length * 6 + 4;
                    
                    // Options
                    doc.setFont(undefined, 'normal');
                    doc.setFontSize(10);
                    q.options.forEach((opt, i) => {
                        const letter = String.fromCharCode(65 + i);
                        const isCorrect = letter === q.correct;
                        
                        if (isCorrect) {
                            doc.setTextColor(40, 167, 69); // Green for correct
                            doc.setFont(undefined, 'bold');
                        } else {
                            doc.setTextColor(0, 0, 0);
                            doc.setFont(undefined, 'normal');
                        }
                        
                        const optionLines = doc.splitTextToSize(`${letter}. ${UI.esc(opt)}`, maxWidth - 5);
                        doc.text(optionLines, margin + 5, yPos);
                        yPos += optionLines.length * 5 + 2;
                    });
                    
                    yPos += 8; // Space between questions
                });
                
                // Footer on last page
                const totalPages = doc.internal.getNumberOfPages();
                for (let i = 1; i <= totalPages; i++) {
                    doc.setPage(i);
                    doc.setFontSize(8);
                    doc.setTextColor(150);
                    doc.text(`Page ${i} of ${totalPages}`, 105, pageHeight - 10, { align: 'center' });
                    doc.text('Generated by QuizMaster', 105, pageHeight - 5, { align: 'center' });
                }
                
                // Save PDF
                doc.save(`${key.replace(/[^a-z0-9]/gi, '_')}-${new Date().toISOString().split('T')[0]}.pdf`);
                
                this.hideLoading();
                this.showToast('PDF created. Check your downloads folder.', 'success');
            }
        } catch (error) {
            this.hideLoading();
            console.error('PDF export error:', error);
            this.showToast('Could not create the PDF. Reload the page and try again.', 'error');
        }
    }

    closeShareModal() {
        document.getElementById('shareModal').classList.remove('active');
        document.body.classList.remove('modal-open');
    }

    copyShareCode() {
        const textarea = document.getElementById('shareCodeOutput');
        textarea.select();
        textarea.setSelectionRange(0, 99999);

        try {
            document.execCommand('copy');
            this.showToast('Link copied. Send it to a friend. It expires in 1 hour.', 'success');
        } catch (err) {
            this.showToast('Your browser blocked copying. Select the link and press Ctrl+C, or long press on a phone.', 'info');
        }
    }

    async importFromCode() {
        if (!this.requireOnline('Importing by link')) return;
        const code = document.getElementById('importCodeInput').value.trim();
        
        if (!code) {
            this.flag('importCodeInput', 'Paste a share link first. Ask the sender to copy it from their Share button.');
            return;
        }
        
        if (!this.isLoggedIn) {
            this.needLogin('import test banks', 'Opening a share link needs an account because links are stored online.');
            return;
        }

        this.showLoading('Importing...');

        try {
            const result = await dbManager.importFromShareCode(code, 'testbank');
            const bankKey = result.bankKey;
            const bankData = result.bankData[bankKey];
            
            if (this.testBanks[bankKey]) {
                if (await this.ask(`Test bank "${bankKey}" already exists. Overwrite?`)) {
                    this.testBanks[bankKey] = this.normalizeBank(bankData, bankKey);
                }
            } else {
                this.testBanks[bankKey] = this.normalizeBank(bankData, bankKey);
            }

            await this.saveData();
            this.updateTestBankList();
            this.updateSelectOptions();
            this.closeImportModal();
            
            this.hideLoading();
            this.showToast('Test bank imported. Find it in Your Test Banks.', 'success');
        } catch (error) {
            this.hideLoading();
            this.showToast(error.code ? this.describeError(error, 'import from this link').text : error.message, 'error');
        }
    }

    // Import Note Functions
    showImportNoteModal() {
        document.getElementById('importNoteModal').classList.add('active');
        document.body.classList.add('modal-open');
        document.getElementById('importNoteCodeInput').value = '';
    }

    closeImportNoteModal() {
        document.getElementById('importNoteModal').classList.remove('active');
        document.body.classList.remove('modal-open');
    }

    async importNoteFromCode() {
        if (!this.requireOnline('Importing by link')) return;
        const code = document.getElementById('importNoteCodeInput').value.trim();
        
        if (!code) {
            this.flag('importNoteCodeInput', 'Paste a note share link first. Ask the sender to copy it from their Share button.');
            return;
        }
        
        if (!this.isLoggedIn) {
            this.needLogin('import notes', 'Opening a share link needs an account because links are stored online.');
            return;
        }

        this.showLoading('Importing note...');

        try {
            const result = await dbManager.importFromShareCode(code, 'note');
            const noteKey = result.bankKey;
            const noteData = result.bankData[noteKey];
            
            if (this.notes[noteKey]) {
                if (await this.ask(`Note "${noteData.title}" already exists. Overwrite?`)) {
                    this.notes[noteKey] = this.normalizeNote(noteData);
                }
            } else {
                this.notes[noteKey] = this.normalizeNote(noteData);
            }

            await this.saveNotes();
            this.updateNotesList();
            this.closeImportNoteModal();
            
            this.hideLoading();
            this.showToast('Note imported. Find it in your notes list.', 'success');
        } catch (error) {
            this.hideLoading();
            this.showToast(error.code ? this.describeError(error, 'import from this link').text : error.message, 'error');
        }
    }

    // ============================================
    // QUIZ FUNCTIONALITY
    // ============================================

    renderTabEmpties() {
        const has = Object.values(this.testBanks).some(b => b.questions && b.questions.length > 0);
        const make = (id, text) => {
            const host = document.getElementById(id);
            if (!host) return;
            host.innerHTML = has ? '' : this.emptyState({ icon: '🗂️', title: 'No test banks to use yet', text, label: 'Create a test bank', onclick: "app.goTo('manage','bankTitle')" });
        };
        make('takeEmpty', 'Quizzes need a test bank with questions. Create one first.');
        make('studyEmpty', 'Flashcards come from a test bank. Create one first.');
        ['selectBank', 'studySelectBank'].forEach((id) => { const el = document.getElementById(id); if (el && el.closest('.input-group')) el.closest('.input-group').style.display = has ? '' : 'none'; });
    }

    updateSelectOptions() {
        this.renderTabEmpties();
        const select = document.getElementById('selectBank');
        if (!select) return;
        
        select.innerHTML = '<option value="">Choose a test bank...</option>';
        
        Object.keys(this.testBanks).forEach(key => {
            const bank = this.testBanks[key];
            if (bank.questions && bank.questions.length > 0) {
                const option = document.createElement('option');
                option.value = key;
                option.textContent = `${bank.title} (${bank.questions.length} questions)`;
                select.appendChild(option);
            }
        });
    }

    loadQuizSettings() {
        const selected = document.getElementById('selectBank').value;
        const settings = document.getElementById('quizSettings');
        
        if (selected) {
            const bank = this.testBanks[selected];
            const totalQuestions = bank.questions.length;
            const questionCountSelect = document.getElementById('questionCount');
            
            // Clear and rebuild options based on available questions
            questionCountSelect.innerHTML = '<option value="all">All Questions</option>';
            
            const options = [10, 30, 50, 100];
            options.forEach(num => {
                if (num <= totalQuestions) {
                    const option = document.createElement('option');
                    option.value = num;
                    option.textContent = `${num} Questions`;
                    questionCountSelect.appendChild(option);
                }
            });
            
            // Always add the exact total if it's not already in the list
            if (!options.includes(totalQuestions) && totalQuestions > 0) {
                const option = document.createElement('option');
                option.value = totalQuestions;
                option.textContent = `${totalQuestions} Questions`;
                questionCountSelect.appendChild(option);
            }
            
            // Add custom option
            const customOption = document.createElement('option');
            customOption.value = 'custom';
            customOption.textContent = 'Custom';
            questionCountSelect.appendChild(customOption);
            
            settings.style.display = 'block';
            
            // Load saved quizzes for this bank
            this.loadSavedQuizzesDropdown();
        } else {
            settings.style.display = 'none';
        }
    }

    toggleCustomQuestionCount() {
        const select = document.getElementById('questionCount');
        const customInput = document.getElementById('customQuestionInput');
        
        if (select.value === 'custom') {
            customInput.style.display = 'block';
        } else {
            customInput.style.display = 'none';
        }
    }

    startQuiz() {
        const selected = document.getElementById('selectBank').value;
        if (!selected) return;

        if (document.getElementById('timerEnabled').checked) {
            const mins = parseFloat(document.getElementById('timeLimit').value);
            if (!(mins > 0)) {
                this.showToast('Enter a time limit of at least 1 minute.', 'warning');
                return;
            }
        }
        this._ending = false;
        this._answering = false;

        // Disable test bank selector during exam
        document.getElementById('selectBank').disabled = true;
        document.getElementById('selectBank').style.opacity = '0.5';
        document.getElementById('selectBank').style.cursor = 'not-allowed';

        this.currentBank = this.testBanks[selected];
        
        // Always shuffle questions for each attempt
        // Get question count preference
        const questionCountSelect = document.getElementById('questionCount').value;
        let questionCount;

        if (questionCountSelect === 'all') {
            questionCount = this.currentBank.questions.length;
        } else if (questionCountSelect === 'custom') {
            questionCount = parseInt(document.getElementById('customQuestionNumber').value) || this.currentBank.questions.length;
            questionCount = Math.min(questionCount, this.currentBank.questions.length);
        } else {
            questionCount = parseInt(questionCountSelect);
            questionCount = Math.min(questionCount, this.currentBank.questions.length);
        }

        // Shuffle and slice questions
        this.currentQuestions = this.shuffleArray([...this.currentBank.questions]).slice(0, questionCount);

        // Check if shuffle answers is enabled
        const shuffleAnswers = document.getElementById('shuffleAnswers').checked;
        if (shuffleAnswers) {
            // Shuffle answers for each question
            this.currentQuestions = this.currentQuestions.map(q => this.shuffleQuestionAnswers(q));
        }

        this.quizState = {
            currentIndex: 0,
            answers: [],
            startTime: Date.now(),
            timeLimit: document.getElementById('timerEnabled').checked ? 
                document.getElementById('timeLimit').value * 60 * 1000 : null,
            timerInterval: null,
            immediateMode: document.getElementById('immediateMode').checked,
            isActive: true
        };

        this.examLocked = true; // Lock the exam
        this.highlightActiveTab(); // Visual indicator

        document.getElementById('quizSettings').style.display = 'none';
        document.getElementById('quizContainer').style.display = 'block';

        if (this.quizState.timeLimit) {
            this.startTimer();
        }

        this.showQuestion();
    }

    shuffleArray(array) {
        const shuffled = [...array];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    }

    shuffleQuestionAnswers(question) {
        // Create a deep copy of the question to avoid modifying the original
        const shuffledQuestion = JSON.parse(JSON.stringify(question));
        
        // Create an array of indices
        const indices = Array.from({ length: shuffledQuestion.options.length }, (_, i) => i);
        
        // Shuffle the indices
        const shuffledIndices = this.shuffleArray(indices);
        
        // Create new options array based on shuffled indices
        const newOptions = shuffledIndices.map(oldIndex => shuffledQuestion.options[oldIndex]);
        
        // Create a mapping from old letters to new letters
        const letterMapping = {};
        shuffledIndices.forEach((oldIndex, newIndex) => {
            const oldLetter = String.fromCharCode(65 + oldIndex); // A, B, C, D
            const newLetter = String.fromCharCode(65 + newIndex);
            letterMapping[oldLetter] = newLetter;
        });
        
        // Update the correct answer(s) based on the new positions
        if (Array.isArray(shuffledQuestion.correct)) {
            // Multiple correct answers
            shuffledQuestion.correct = shuffledQuestion.correct.map(letter => letterMapping[letter]);
        } else {
            // Single correct answer
            shuffledQuestion.correct = letterMapping[shuffledQuestion.correct];
        }
        
        // Update the options
        shuffledQuestion.options = newOptions;
        
        return shuffledQuestion;
    }

    startTimer() {
        const timerDiv = document.createElement('div');
        timerDiv.id = 'quizTimer';
        timerDiv.style.display = 'none'; // Hidden, we'll use inline timer
        document.body.appendChild(timerDiv);

        this.quizState.timerInterval = setInterval(() => {
            if (!this.quizState.isActive) {
                clearInterval(this.quizState.timerInterval);
                const timer = document.getElementById('quizTimer');
                if (timer) timer.remove();
                return;
            }

            const elapsed = Date.now() - this.quizState.startTime;
            const remaining = this.quizState.timeLimit - elapsed;

            if (remaining <= 0) {
                this.endQuiz();
                return;
            }

            const mins = Math.floor(remaining / 60000);
            const secs = Math.floor((remaining % 60000) / 1000);
            const timeText = `⏱️ ${mins}:${secs.toString().padStart(2, '0')}`;
            
            // Update hidden timer (for reference)
            timerDiv.textContent = timeText;
            
            // Update inline timer if it exists
            const inlineTimer = document.getElementById('quizTimerInline');
            if (inlineTimer) {
                inlineTimer.textContent = timeText;
                if (remaining < 60000) {
                    inlineTimer.classList.add('warning');
                } else {
                    inlineTimer.classList.remove('warning');
                }
            }
        }, 1000);
    }

    showQuestion() {
        const container = document.getElementById('quizContainer');
        const q = this.currentQuestions[this.quizState.currentIndex];

        const progress = ((this.quizState.currentIndex + 1) / this.currentQuestions.length) * 100;
        
        // Check if timer is enabled
        const showSaveButton = !this.quizState.timeLimit;
        
        // Get timer display if exists
        const timerElement = document.getElementById('quizTimer');
        const timerHTML = timerElement ? `<div id="quizTimerInline" class="quiz-timer-inline">${timerElement.textContent}</div>` : '';

        container.innerHTML = `
            <div class="progress-bar">
                <div class="progress-fill" style="width: ${progress}%"></div>
            </div>
            <div class="quiz-action-buttons" style="text-align: right; margin-bottom: 10px; display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap;">
                ${showSaveButton ? '<button class="btn btn-success" onclick="app.saveQuizProgress()" style="min-width: auto; padding: 8px 16px;">💾 Save Quiz</button>' : ''}
                <button class="btn btn-danger" onclick="app.exitQuiz()" style="min-width: auto; padding: 8px 16px;">❌ Exit Test</button>
            </div>
            <div class="quiz-question">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; gap: 15px; flex-wrap: wrap;">
                    <h3 style="margin: 0;">Question ${this.quizState.currentIndex + 1} of ${this.currentQuestions.length}</h3>
                    ${timerHTML}
                </div>
                <p style="font-size: 1.2em; margin: 20px 0;">${UI.esc(q.question)}</p>
                <div class="quiz-options">
                    ${q.isMultipleChoice ? 
                        `<p style="color: var(--accent); font-weight: bold; margin-bottom: 10px;">⚠️ Multiple correct answers</p>` : ''}
                    ${q.options.map((opt, i) => {
                        const letter = String.fromCharCode(65 + i);
                        const inputType = q.isMultipleChoice ? 'checkbox' : 'radio';
                        return `
                            <div class="quiz-option" onclick="app.selectAnswer('${letter}', this, ${q.isMultipleChoice}, event)" data-answer="${letter}">
                                <input type="${inputType}" name="answer" value="${letter}" id="opt${i}" style="display: none;">
                                <label for="opt${i}">${letter}. ${UI.esc(opt)}</label>
                            </div>
                        `;
                    }).join('')}
                </div>
                <button class="btn btn-primary" onclick="app.submitAnswer()" style="margin-top: 20px;">
                    ${this.quizState.immediateMode ? 'Submit Answer' : 'Next Question'}
                </button>
            </div>
        `;
    }

    async exitQuiz() {
        if (await this.ask('Are you sure you want to exit the exam? Your progress will not be saved.')) {
            this.quizState.isActive = false;
            this.examLocked = false;
            this.removeTabHighlight(); // Remove red glow
            
            // Re-enable test bank selector
            const selectBank = document.getElementById('selectBank');
            if (selectBank) {
                selectBank.disabled = false;
                selectBank.style.opacity = '1';
                selectBank.style.cursor = 'pointer';
            }
            
            if (this.quizState.timerInterval) {
                clearInterval(this.quizState.timerInterval);
            }
            const timer = document.getElementById('quizTimer');
            if (timer) timer.remove();
            
            // Switch to Quiz tab instead of reloading
            document.getElementById('quizContainer').innerHTML = '';
            this.switchTab('take');
        }
    }

    async saveQuizProgress() {
        const confirmSave = await this.ask('Do you want to save this quiz and continue later?\n\nClick OK to save and exit, or Cancel to continue the quiz.');
        
        if (!confirmSave) {
            return; // User chose to continue the quiz
        }

        // Save the quiz
        try {
            this.showLoading('Saving quiz progress...');
            
            const selectedBank = document.getElementById('selectBank').value;
            
            if (!selectedBank) {
                throw new Error('No test bank selected');
            }
            
            const quizData = {
                currentIndex: this.quizState.currentIndex,
                answers: this.quizState.answers,
                startTime: this.quizState.startTime,
                immediateMode: this.quizState.immediateMode,
                questions: this.currentQuestions,
                totalQuestions: this.currentQuestions.length
            };

            if (this.isLoggedIn) {
                
                // Check if dbManager has userId set
                if (!dbManager.userId) {
                    console.error('dbManager.userId is not set!');
                    // Try to set it from auth
                    const currentUser = auth.currentUser;
                    if (currentUser) {
                        dbManager.setUser(currentUser.uid);
                    } else {
                        throw new Error('No authenticated user found');
                    }
                }
                
                await dbManager.saveQuizProgress(selectedBank, quizData);
            } else {
                // Save to localStorage for guests
                const savedQuizzes = JSON.parse(localStorage.getItem('savedQuizzes') || '{}');
                savedQuizzes[selectedBank] = {
                    ...quizData,
                    savedAt: new Date().toISOString()
                };
                localStorage.setItem('savedQuizzes', JSON.stringify(savedQuizzes));
            }

            this.hideLoading();
            this.showToast('Quiz finished. Your score is saved in Analytics.', 'success');
            
            // Clean up and return to quiz tab
            this.quizState.isActive = false;
            this.examLocked = false;
            
            const selectBank = document.getElementById('selectBank');
            if (selectBank) {
                selectBank.disabled = false;
                selectBank.style.opacity = '1';
                selectBank.style.cursor = 'pointer';
            }
            
            if (this.quizState.timerInterval) {
                clearInterval(this.quizState.timerInterval);
            }
            const timer = document.getElementById('quizTimer');
            if (timer) timer.remove();
            
            // Delay reload to let user see success message
            setTimeout(() => {
                location.reload();
            }, 1500); // 1.5 second delay
        } catch (error) {
            this.hideLoading();
            console.error('Save quiz error:', error);
            console.error('Error message:', error.message);
            console.error('Error stack:', error.stack);
            this.reportError(error, 'save your quiz');
        }
    }

    async continueQuiz() {
        const selectedBank = document.getElementById('selectBank').value;
        if (!selectedBank) {
            this.flag('selectBank', 'Choose a test bank first.');
            return;
        }

        try {
            this.showLoading('Loading saved quiz...');
            
            let savedQuiz = null;
            if (this.isLoggedIn) {
                
                // Check if dbManager has userId set
                if (!dbManager.userId) {
                    console.error('dbManager.userId is not set!');
                    const currentUser = auth.currentUser;
                    if (currentUser) {
                        dbManager.setUser(currentUser.uid);
                    } else {
                        throw new Error('No authenticated user found');
                    }
                }
                
                savedQuiz = await dbManager.loadQuizProgress(selectedBank);
            } else {
                const savedQuizzes = JSON.parse(localStorage.getItem('savedQuizzes') || '{}');
                savedQuiz = savedQuizzes[selectedBank];
            }

            if (!savedQuiz) {
                this.hideLoading();
                console.error('No saved quiz found for bank:', selectedBank);
                this.showToast('No saved quiz for this test bank. Start a new quiz instead.', 'warning');
                return;
            }

            // Load the test bank questions
            const bank = this.testBanks[selectedBank];
            if (!bank) {
                this.hideLoading();
                console.error('Test bank not found:', selectedBank);
                this.showToast('Could not find that test bank. It may have been deleted. Pick another one.', 'error');
                return;
            }
            this.currentBank = bank;  // FIX: Set to bank object, not string
            this._ending = false;
            this._answering = false;
            this.currentQuestions = (Array.isArray(savedQuiz.questions) && savedQuiz.questions.length) ? savedQuiz.questions : bank.questions;

            // Restore quiz state
            this.quizState = {
                currentIndex: savedQuiz.currentIndex,
                answers: savedQuiz.answers || [],
                startTime: savedQuiz.startTime,
                timeLimit: null, // Saved quizzes don't have timers
                timerInterval: null,
                immediateMode: savedQuiz.immediateMode,
                isActive: true
            };

            this.examLocked = true;
            
            // Disable test bank selector during exam
            const selectBankElem = document.getElementById('selectBank');
            if (selectBankElem) {
                selectBankElem.disabled = true;
                selectBankElem.style.opacity = '0.5';
                selectBankElem.style.cursor = 'not-allowed';
            }

            document.getElementById('quizSettings').style.display = 'none';
            document.getElementById('quizContainer').style.display = 'block';
            
            this.showQuestion();
            this.hideLoading();
            this.showToast('Quiz resumed. Continue where you left off.', 'success');
        } catch (error) {
            this.hideLoading();
            console.error('Continue quiz error:', error);
            console.error('Error message:', error.message);
            console.error('Error stack:', error.stack);
            this.reportError(error, 'load your saved quiz');
        }
    }

    async loadSavedQuizzesDropdown() {
        const selectedBank = document.getElementById('selectBank').value;
        if (!selectedBank) return;

        try {
            let savedQuiz = null;
            if (this.isLoggedIn) {
                savedQuiz = await dbManager.loadQuizProgress(selectedBank);
            } else {
                const savedQuizzes = JSON.parse(localStorage.getItem('savedQuizzes') || '{}');
                savedQuiz = savedQuizzes[selectedBank];
            }

            const savedQuizzesSection = document.getElementById('savedQuizzesSection');
            const dropdown = document.getElementById('savedQuizzesDropdown');
            const infoText = document.getElementById('savedQuizInfo');
            const continueBtn = document.getElementById('continueQuizBtn');
            const deleteBtn = document.getElementById('deleteQuizBtn');

            if (savedQuiz) {
                savedQuizzesSection.style.display = 'block';
                
                // Convert savedAt timestamp
                let savedAtDate;
                if (savedQuiz.savedAt) {
                    if (savedQuiz.savedAt.toDate) {
                        // Firestore Timestamp
                        savedAtDate = savedQuiz.savedAt.toDate();
                    } else {
                        // ISO string from localStorage
                        savedAtDate = new Date(savedQuiz.savedAt);
                    }
                } else {
                    savedAtDate = new Date();
                }

                const formattedDate = savedAtDate.toLocaleDateString();
                const formattedTime = savedAtDate.toLocaleTimeString();
                
                dropdown.innerHTML = `
                    <option value="saved">Question ${savedQuiz.currentIndex + 1} of ${savedQuiz.totalQuestions} - Saved on ${formattedDate} at ${formattedTime}</option>
                `;
                
                infoText.textContent = `You have a saved quiz at question ${savedQuiz.currentIndex + 1}. Click "Continue Quiz" to resume.`;
                continueBtn.style.display = 'block';
                if (deleteBtn) deleteBtn.style.display = 'block';
            } else {
                savedQuizzesSection.style.display = 'none';
                continueBtn.style.display = 'none';
                if (deleteBtn) deleteBtn.style.display = 'none';
            }
        } catch (error) {
            console.error('Load saved quizzes error:', error);
        }
    }

    onSavedQuizSelect() {
        // This function is called when user selects from the dropdown
        const dropdown = document.getElementById('savedQuizzesDropdown');
        const continueBtn = document.getElementById('continueQuizBtn');
        const deleteBtn = document.getElementById('deleteQuizBtn');
        
        if (dropdown.value === 'saved') {
            continueBtn.style.display = 'block';
            if (deleteBtn) deleteBtn.style.display = 'block';
        } else {
            continueBtn.style.display = 'none';
            if (deleteBtn) deleteBtn.style.display = 'none';
        }
    }

    async deleteSavedQuiz() {
        const selectedBank = document.getElementById('selectBank').value;
        if (!selectedBank) {
            this.flag('selectBank', 'Choose a test bank first.');
            return;
        }

        const confirmDelete = await this.ask('Are you sure you want to delete this saved quiz? This cannot be undone.');
        if (!confirmDelete) {
            return;
        }

        try {
            this.showLoading('Deleting saved quiz...');

            if (this.isLoggedIn) {
                await dbManager.deleteQuizProgress(selectedBank);
            } else {
                // Delete from localStorage for guests
                const savedQuizzes = JSON.parse(localStorage.getItem('savedQuizzes') || '{}');
                delete savedQuizzes[selectedBank];
                localStorage.setItem('savedQuizzes', JSON.stringify(savedQuizzes));
            }

            this.hideLoading();
            this.showToast('Saved quiz deleted.', 'success');

            // Refresh the saved quizzes dropdown
            await this.loadSavedQuizzesDropdown();
        } catch (error) {
            this.hideLoading();
            console.error('Delete saved quiz error:', error);
            this.reportError(error, 'delete the saved quiz');
        }
    }

    selectAnswer(answer, element, isMultipleChoice, event) {
        // Prevent any default behavior
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }
        
        if (isMultipleChoice) {
            // Multiple choice - use checkboxes
            const wasSelected = element.classList.contains('selected');
            
            // Toggle visual selection
            element.classList.toggle('selected');
            
            // Get the checkbox input and set its state explicitly
            const checkboxInput = element.querySelector('input[type="checkbox"]');
            if (checkboxInput) {
                checkboxInput.checked = !wasSelected; // Set to opposite of previous state
            }
            
            // Update temp storage for validation
            if (!this.tempMultipleAnswers) {
                this.tempMultipleAnswers = [];
            }
            
            if (!wasSelected) {
                // Was not selected, now is selected - add answer
                if (!this.tempMultipleAnswers.includes(answer)) {
                    this.tempMultipleAnswers.push(answer);
                }
            } else {
                // Was selected, now is not - remove answer
                this.tempMultipleAnswers = this.tempMultipleAnswers.filter(a => a !== answer);
            }
        } else {
            // Single answer - use radio buttons
            // Clear all other options
            document.querySelectorAll('.quiz-option').forEach(opt => {
                opt.classList.remove('selected');
            });
            element.classList.add('selected');
            
            // Check this radio input
            const radioInput = element.querySelector('input[type="radio"]');
            if (radioInput) {
                radioInput.checked = true;
            }
        }
    }

    submitAnswer() {
        if (this._answering || !this.quizState.isActive) return;   // ignore double clicks while feedback is showing
        const q = this.currentQuestions[this.quizState.currentIndex];
        let answer = null;
        
        if (q.isMultipleChoice) {
            // Multiple choice - get checked checkboxes
            const checkedBoxes = Array.from(document.querySelectorAll('#quizContainer input[type="checkbox"]:checked'));
            answer = checkedBoxes.map(cb => cb.value).sort();
            
            // Fallback: use temp storage if checkboxes aren't checked
            if (answer.length === 0 && this.tempMultipleAnswers && this.tempMultipleAnswers.length > 0) {
                answer = [...this.tempMultipleAnswers].sort();
            }
            
            if (answer.length === 0 && this.quizState.immediateMode) {
                this.showToast('Choose at least one answer, then submit.', 'warning');
                return;
            }
        } else {
            // Single choice - get checked radio button
            let selected = document.querySelector('#quizContainer input[name="answer"]:checked');
            
            // Fallback: if no radio checked, look for selected class
            if (!selected) {
                const selectedDiv = document.querySelector('#quizContainer .quiz-option.selected');
                if (selectedDiv) {
                    const radioInput = selectedDiv.querySelector('input[type="radio"]');
                    if (radioInput) {
                        radioInput.checked = true;
                        selected = radioInput;
                    }
                }
            }
            
            if (!selected && this.quizState.immediateMode) {
                this.showToast('Choose an answer, then submit.', 'warning');
                return;
            }
            answer = selected ? selected.value : null;
        }

        const correct = q.correct;
        let isCorrect = false;
        
        if (q.isMultipleChoice) {
            // Compare arrays
            const sortedCorrect = Array.isArray(correct) ? [...correct].sort() : [correct].sort();
            isCorrect = JSON.stringify(answer) === JSON.stringify(sortedCorrect);
        } else {
            isCorrect = answer === correct;
        }
        
        this.quizState.answers.push({
            questionId: this.currentQuestions[this.quizState.currentIndex].id,
            selected: answer,
            correct: correct,
            isCorrect: isCorrect
        });

        // Clear temp multiple answers
        this.tempMultipleAnswers = [];

        if (this.quizState.immediateMode && answer) {
            this._answering = true;
            this.showFeedback(isCorrect);
        } else {
            this.nextQuestion();
        }
    }

    showFeedback(isCorrect) {
        const options = document.querySelectorAll('.quiz-option');
        const q = this.currentQuestions[this.quizState.currentIndex];
        const correctAnswers = Array.isArray(q.correct) ? q.correct : [q.correct];

        options.forEach((opt, i) => {
            const letter = String.fromCharCode(65 + i);
            const input = opt.querySelector('input');
            
            if (correctAnswers.includes(letter)) {
                opt.classList.add('correct');
            } else if (input.checked && !isCorrect) {
                opt.classList.add('incorrect');
            }
            opt.style.pointerEvents = 'none';
        });

        setTimeout(() => {
            this.nextQuestion();
        }, 2000);
    }

    nextQuestion() {
        this._answering = false;
        if (!this.quizState.isActive) return;   // quiz was exited / saved during the feedback delay
        this.quizState.currentIndex++;
        if (this.quizState.currentIndex < this.currentQuestions.length) {
            this.showQuestion();
        } else {
            this.endQuiz();
        }
    }

    async endQuiz() {
        if (this._ending || !this.quizState.isActive) return;   // timer + manual finish must not record two attempts
        this._ending = true;
        this.quizState.isActive = false;
        if (this.quizState.timerInterval) clearInterval(this.quizState.timerInterval);
        // Show loading while processing results
        this.showLoading('Calculating your results...');
        
        // DELETE SAVED QUIZ WHEN COMPLETING
        const selectedBank = document.getElementById('selectBank')?.value;
        if (selectedBank) {
            try {
                if (this.isLoggedIn) {
                    await dbManager.deleteQuizProgress(selectedBank);
                } else {
                    const savedQuizzes = JSON.parse(localStorage.getItem('savedQuizzes') || '{}');
                    delete savedQuizzes[selectedBank];
                    localStorage.setItem('savedQuizzes', JSON.stringify(savedQuizzes));
                }
            } catch (error) {
                console.error('Error deleting saved quiz:', error);
                // Don't show error to user, just log it
            }
        }
        
        this.quizState.isActive = false;
        this.examLocked = false; // Unlock when exam ends
        this.removeTabHighlight(); // Remove visual indicator

        // Re-enable test bank selector
        const selectBank = document.getElementById('selectBank');
        if (selectBank) {
            selectBank.disabled = false;
            selectBank.style.opacity = '1';
            selectBank.style.cursor = 'pointer';
        }

        if (this.quizState.timerInterval) {
            clearInterval(this.quizState.timerInterval);
            const timer = document.getElementById('quizTimer');
            if (timer) timer.remove();
        }

        const score = this.quizState.answers.filter(a => a.isCorrect).length;
        const total = this.quizState.answers.length;
        const percentage = total > 0 ? ((score / total) * 100).toFixed(1) : '0.0';
        const duration = Date.now() - this.quizState.startTime;

        this.currentBank.attempts.push({
            date: new Date().toISOString(),
            score: score,
            total: total,
            questionCount: total,
            percentage: percentage,
            duration: duration,
            answers: this.quizState.answers
        });

        await this.saveData();

        let message = '';
        let icon = '';
        if (percentage <= 40) {
            message = 'Keep Practicing!';
            icon = '📚';
        } else if (percentage <= 70) {
            message = "Study more, you're almost there!";
            icon = '💪';
        } else if (percentage <= 85) {
            message = 'Great Job! I know you can do better!';
            icon = '🎯';
        } else {
            message = "Excellent!";
            icon = '🎉';
        }

        // Store results for pagination
        this.quizResults = {
            currentPage: 0,
            answers: this.quizState.answers,
            questions: this.currentQuestions
        };

        const container = document.getElementById('quizContainer');
        container.innerHTML = `
            <div style="text-align: center; padding: 40px 20px;">
                <div class="feedback-icon">${icon}</div>
                <h2>${message}</h2>
                <h3 style="margin: 20px 0;">Score: ${score}/${total} (${percentage}%)</h3>
                <p style="color: var(--text-muted);">Time: ${Math.floor(duration / 60000)} minutes ${Math.floor((duration % 60000) / 1000)} seconds</p>
                
                <!-- Results Display Area -->
                <div style="margin: 30px 0; text-align: left;" id="resultsContainer">
                    <!-- Results will be rendered here -->
                </div>
                
                <!-- MOBILE-OPTIMIZED NAVIGATION -->
                <div class="results-navigation-wrapper">
                    <!-- Previous/Next Buttons Row -->
                    <div class="results-nav-buttons">
                        <button class="btn btn-secondary" onclick="app.navigateResults('prev')" id="prevResultBtn">
                            ⬅️ Previous
                        </button>
                        <button class="btn btn-secondary" onclick="app.navigateResults('next')" id="nextResultBtn">
                            Next ➡️
                        </button>
                    </div>
                    
                    <!-- Question Label and Page Numbers -->
                    <div class="results-question-label">
                        <span>Question:</span>
                        <div id="resultPageNumbers"></div>
                    </div>
                </div>
                
                <!-- Current Question Indicator -->
                <div class="results-current-indicator">
                    Showing question <strong id="currentQuestionNum">1</strong> of <strong>${total}</strong>
                </div>
                
                <!-- Action Buttons -->
                <div class="results-action-buttons">
                    <button class="btn btn-primary" onclick="app.retakeQuiz()">🔄 Retake Test</button>
                    <button class="btn btn-secondary" onclick="location.reload()">🏠 Back to Home</button>
                </div>
            </div>
        `;

        this.renderResultsPage();
        this.updateAnalytics();
        
        // Hide loading indicator after results are rendered
        this.hideLoading();
    }

    renderResultsPage() {
        const currentIndex = this.quizResults.currentPage;
        const a = this.quizResults.answers[currentIndex];
        const question = this.quizResults.questions[currentIndex];
        const correctAnswers = Array.isArray(a.correct) ? a.correct : [a.correct];
        const selectedAnswers = Array.isArray(a.selected) ? a.selected : [a.selected];
        
        const resultsContainer = document.getElementById('resultsContainer');
        resultsContainer.innerHTML = `
            <div style="background: var(--surface-2); padding: 20px; margin: 15px 0; border-radius: 8px; border-left: 5px solid ${a.isCorrect ? '#28a745' : '#dc3545'};">
                <h4 style="color: var(--text); margin-bottom: 15px;">Question ${currentIndex + 1}: ${UI.esc(question.question)}</h4>
                ${question.isMultipleChoice ? '<p style="color: var(--accent); font-size: 0.9em; margin-bottom: 10px;">(Multiple Answers)</p>' : ''}
                ${question.options.map((opt, optIndex) => {
                    const letter = String.fromCharCode(65 + optIndex);
                    const isCorrect = correctAnswers.includes(letter);
                    const isSelected = selectedAnswers.includes(letter);
                    let bgColor = 'var(--surface)';
                    let textColor = 'var(--text)';
                    let icon = '';
                    
                    if (isCorrect && isSelected) {
                        bgColor = 'rgba(40,167,69,0.22)';
                        textColor = '#bff0cb';
                        icon = '✅';
                    } else if (isCorrect && !isSelected) {
                        bgColor = 'rgba(40,167,69,0.22)';
                        textColor = '#bff0cb';
                        icon = '✓';
                    } else if (!isCorrect && isSelected) {
                        bgColor = 'rgba(220,53,69,0.22)';
                        textColor = '#ffc9cf';
                        icon = '❌';
                    }
                    
                    return `
                        <div style="background: ${bgColor}; padding: 12px; margin: 8px 0; border-radius: 6px; color: ${textColor}; font-weight: ${isCorrect || isSelected ? 'bold' : 'normal'};">
                            ${icon} ${letter}. ${UI.esc(opt)}
                        </div>
                    `;
                }).join('')}
            </div>
        `;
        
        // Update pagination buttons
        this.updateResultsPagination();
    }

    updateResultsPagination() {
        const total = this.quizResults.answers.length;
        const current = this.quizResults.currentPage;
        
        // Update prev/next buttons
        const prevBtn = document.getElementById('prevResultBtn');
        const nextBtn = document.getElementById('nextResultBtn');
        
        if (prevBtn && nextBtn) {
            prevBtn.disabled = current === 0;
            nextBtn.disabled = current === total - 1;
            prevBtn.style.opacity = current === 0 ? '0.5' : '1';
            nextBtn.style.opacity = current === total - 1 ? '0.5' : '1';
            prevBtn.style.cursor = current === 0 ? 'not-allowed' : 'pointer';
            nextBtn.style.cursor = current === total - 1 ? 'not-allowed' : 'pointer';
        }
        
        // Update current question number
        const currentNumSpan = document.getElementById('currentQuestionNum');
        if (currentNumSpan) {
            currentNumSpan.textContent = current + 1;
        }
        
        // Generate page numbers
        const pageNumbersDiv = document.getElementById('resultPageNumbers');
        if (!pageNumbersDiv) return;
        
        pageNumbersDiv.innerHTML = '';
        
        for (let i = 0; i < total; i++) {
            const isCorrect = this.quizResults.answers[i].isCorrect;
            const btn = document.createElement('button');
            btn.textContent = i + 1;
            btn.className = 'btn';
            
            // Determine background color
            let bgColor;
            if (i === current) {
                bgColor = '#667eea'; // Current question - purple
            } else if (isCorrect) {
                bgColor = '#28a745'; // Correct - green
            } else {
                bgColor = '#dc3545'; // Incorrect - red
            }
            
            btn.style.cssText = `
                min-width: 40px;
                max-width: 40px;
                height: 40px;
                padding: 0;
                margin: 0;
                background: ${bgColor};
                color: white;
                opacity: ${i === current ? '1' : '0.7'};
                font-weight: ${i === current ? 'bold' : 'normal'};
                border: ${i === current ? '3px solid #fff' : 'none'};
                box-shadow: ${i === current ? '0 0 0 2px #667eea' : 'none'};
                transition: all 0.3s ease;
            `;
            
            btn.onclick = () => this.navigateResults(i);
            
            // Add hover effect
            btn.onmouseover = () => {
                if (i !== current) {
                    btn.style.opacity = '1';
                    btn.style.transform = 'scale(1.1)';
                }
            };
            
            btn.onmouseout = () => {
                if (i !== current) {
                    btn.style.opacity = '0.7';
                    btn.style.transform = 'scale(1)';
                }
            };
            
            pageNumbersDiv.appendChild(btn);
        }
    }

    navigateResults(direction) {
        if (typeof direction === 'number') {
            this.quizResults.currentPage = direction;
        } else if (direction === 'prev') {
            if (this.quizResults.currentPage > 0) {
                this.quizResults.currentPage--;
            }
        } else if (direction === 'next') {
            if (this.quizResults.currentPage < this.quizResults.answers.length - 1) {
                this.quizResults.currentPage++;
            }
        }
        
        this.renderResultsPage();
        
        // Smooth scroll to top of results
        document.getElementById('resultsContainer').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    retakeQuiz() {
        // Keep exam locked
        this.examLocked = true;
        this.highlightActiveTab(); // Add red glow indicator
        
        // Disable test bank selector
        document.getElementById('selectBank').disabled = true;
        document.getElementById('selectBank').style.opacity = '0.5';
        document.getElementById('selectBank').style.cursor = 'not-allowed';
        
        this.quizState = {
            currentIndex: 0,
            answers: [],
            startTime: Date.now(),
            timeLimit: this.quizState.timeLimit,
            timerInterval: null,
            immediateMode: this.quizState.immediateMode,
            isActive: true
        };

        // Always shuffle for each attempt
        this.currentQuestions = this.shuffleArray([...this.currentBank.questions]);

        // Check if shuffle answers was enabled
        const shuffleAnswers = document.getElementById('shuffleAnswers')?.checked || false;
        if (shuffleAnswers) {
            // Shuffle answers for each question
            this.currentQuestions = this.currentQuestions.map(q => this.shuffleQuestionAnswers(q));
        }

        if (this.quizState.timeLimit) {
            this.startTimer();
        }

        this.showQuestion();
    }

    // ============================================
    // ANALYTICS
    // ============================================

    showAnalyticsChart(type) {
        const content = document.getElementById('analyticsContent');
        
        if (type === 'table') {
            this.updateAnalytics();
            return;
        }
        
        const bankData = [];
        Object.values(this.testBanks).forEach(bank => {
            if (bank.attempts.length > 0) {
                const avgScore = bank.attempts.reduce((sum, att) => sum + parseFloat(att.percentage), 0) / bank.attempts.length;
                
                bankData.push({
                    name: bank.title,
                    score: avgScore.toFixed(1),
                    attempts: bank.attempts.length
                });
            }
        });
        
        if (bankData.length === 0) {
            content.innerHTML = this.emptyState({ icon: '📊', title: 'No scores yet', text: 'Your scores appear here after you finish a quiz.', label: 'Take a quiz', onclick: "app.goTo('take')" });
            return;
        }
        
        if (type === 'bar') {
            this.renderBarChart(bankData, content);
        } else if (type === 'pie') {
            this.renderPieChart(content);
        }
    }

    renderBarChart(data, container) {
        let html = '<div style="padding: 20px;"><h3>Average Scores by Test Bank</h3>';
        
        data.forEach(item => {
            const percentage = parseFloat(item.score);
            const color = percentage >= 80 ? '#28a745' : percentage >= 60 ? '#ffc107' : '#dc3545';
            html += `
                <div style="margin: 20px 0;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
                        <strong>${UI.esc(item.name)}</strong>
                        <span>${item.score}% (${item.attempts} attempts)</span>
                    </div>
                    <div style="background: var(--surface-2); border-radius: 10px; height: 30px; overflow: hidden;">
                        <div style="background: ${color}; height: 100%; width: ${percentage}%; transition: width 0.3s; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold;">
                            ${percentage >= 10 ? item.score + '%' : ''}
                        </div>
                    </div>
                </div>
            `;
        });
        html += '</div>';
        container.innerHTML = html;
    }

    renderLineChart(container) {
        let html = '<div style="padding: 20px;"><h3>Score Progression Over Time</h3>';
        
        const allAttempts = [];
        Object.values(this.testBanks).forEach(bank => {
            bank.attempts.forEach(att => {
                allAttempts.push({
                    date: new Date(att.date),
                    score: parseFloat(att.percentage),
                    bank: bank.title
                });
            });
        });
        
        allAttempts.sort((a, b) => a.date - b.date);
        
        if (allAttempts.length === 0) {
            container.innerHTML = this.emptyState({ icon: '📈', title: 'No scores yet', text: 'Your scores appear here after you finish a quiz.', label: 'Take a quiz', onclick: "app.goTo('take')" });
            return;
        }
        
        html += '<div style="position: relative; height: 300px; border-left: 2px solid #dee2e6; border-bottom: 2px solid #dee2e6; padding: 20px;">';
        
        const maxScore = 100;
        allAttempts.forEach((att, i) => {
            const left = (i / (allAttempts.length - 1 || 1)) * 90;
            const bottom = (att.score / maxScore) * 90;
            const color = att.score >= 80 ? '#28a745' : att.score >= 60 ? '#ffc107' : '#dc3545';
            
            html += `
                <div style="position: absolute; left: ${left}%; bottom: ${bottom}%; width: 12px; height: 12px; background: ${color}; border-radius: 50%; transform: translate(-50%, 50%);" title="${UI.esc(att.bank)}: ${att.score}%"></div>
            `;
            
            if (i > 0) {
                const prevLeft = ((i - 1) / (allAttempts.length - 1 || 1)) * 90;
                const prevBottom = (allAttempts[i - 1].score / maxScore) * 90;
                html += `
                    <svg style="position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none;">
                        <line x1="${prevLeft}%" y1="${100 - prevBottom}%" x2="${left}%" y2="${100 - bottom}%" stroke="${color}" stroke-width="2"/>
                    </svg>
                `;
            }
        });
        
        html += '</div></div>';
        container.innerHTML = html;
    }

    renderPieChart(container) {
        const allAttempts = [];
        Object.values(this.testBanks).forEach(bank => {
            bank.attempts.forEach(att => {
                allAttempts.push(parseFloat(att.percentage));
            });
        });
        
        if (allAttempts.length === 0) {
            container.innerHTML = this.emptyState({ icon: '📈', title: 'No scores yet', text: 'Your scores appear here after you finish a quiz.', label: 'Take a quiz', onclick: "app.goTo('take')" });
            return;
        }
        
        const ranges = {
            'Excellent (85-100%)': { count: 0, color: '#28a745' },
            'Good (70-84%)': { count: 0, color: '#17a2b8' },
            'Fair (50-69%)': { count: 0, color: '#ffc107' },
            'Needs Improvement (0-49%)': { count: 0, color: '#dc3545' }
        };
        
        allAttempts.forEach(score => {
            if (score >= 85) ranges['Excellent (85-100%)'].count++;
            else if (score >= 70) ranges['Good (70-84%)'].count++;
            else if (score >= 50) ranges['Fair (50-69%)'].count++;
            else ranges['Needs Improvement (0-49%)'].count++;
        });
        
        let html = '<div style="padding: 20px;"><h3>Score Distribution</h3>';
        html += '<div class="pie-chart-container" style="display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 40px;">';
        html += '<svg width="300" height="300" viewBox="0 0 300 300">';
        
        let currentAngle = 0;
        const total = allAttempts.length;
        
        Object.entries(ranges).forEach(([label, data]) => {
            if (data.count === 0) return;
            
            const percentage = data.count / total;
            const angle = percentage * 360;
            const endAngle = currentAngle + angle;
            
            const startX = 150 + 120 * Math.cos((currentAngle - 90) * Math.PI / 180);
            const startY = 150 + 120 * Math.sin((currentAngle - 90) * Math.PI / 180);
            const endX = 150 + 120 * Math.cos((endAngle - 90) * Math.PI / 180);
            const endY = 150 + 120 * Math.sin((endAngle - 90) * Math.PI / 180);
            
            const largeArc = angle > 180 ? 1 : 0;
            
            html += `
                <path d="M 150 150 L ${startX} ${startY} A 120 120 0 ${largeArc} 1 ${endX} ${endY} Z" 
                    fill="${data.color}" 
                    stroke="white" 
                    stroke-width="2"/>
            `;
            
            currentAngle = endAngle;
        });
        
        html += '</svg>';
        html += '<div class="pie-chart-legend">';
        
        Object.entries(ranges).forEach(([label, data]) => {
            const percentage = ((data.count / allAttempts.length) * 100).toFixed(1);
            html += `
                <div style="margin: 10px 0; display: flex; align-items: center; justify-content: space-between;">
                    <div style="display: flex; align-items: center; flex: 1;">
                        <div style="width: 20px; height: 20px; background: ${data.color}; margin-right: 10px; border-radius: 4px; flex-shrink: 0;"></div>
                        <span><strong>${label}:</strong></span>
                    </div>
                    <span style="margin-left: 15px; white-space: nowrap;"><strong>${data.count} (${percentage}%)</strong></span>
                </div>
            `;
        });
        
        html += '</div></div></div>';
        container.innerHTML = html;
    }

    updateAnalytics() {
        const content = document.getElementById('analyticsContent');
        if (!Object.values(this.testBanks).some(b => b.attempts.length > 0)) {
            const hasBanks = Object.keys(this.testBanks).length > 0;
            content.innerHTML = this.emptyState({
                icon: '📊',
                title: 'No scores yet',
                text: hasBanks ? 'Your scores appear here after you finish a quiz.' : 'Create a test bank first. Then your quiz scores appear here.',
                label: hasBanks ? 'Take a quiz' : 'Create a test bank',
                onclick: hasBanks ? "app.goTo('take')" : "app.goTo('manage','bankTitle')"
            });
            return;
        }
        let html = '<div class="stats-grid">';

        let totalAttempts = 0;
        let totalQuestions = 0;
        let totalCorrect = 0;

        Object.values(this.testBanks).forEach(bank => {
            totalAttempts += bank.attempts.length;
            bank.attempts.forEach(att => {
                totalQuestions += att.total;
                totalCorrect += att.score;
            });
        });

        const overallPercentage = totalQuestions > 0 ? 
            ((totalCorrect / totalQuestions) * 100).toFixed(1) : 0;

        html += `
            <div class="stat-card">
                <h3>${Object.keys(this.testBanks).length}</h3>
                <p>Test Banks</p>
            </div>
            <div class="stat-card">
                <h3>${totalAttempts}</h3>
                <p>Total Attempts</p>
            </div>
            <div class="stat-card">
                <h3>${overallPercentage}%</h3>
                <p>Overall Score</p>
            </div>
        `;
        html += '</div>';

        html += '<h3 style="margin-top: 40px; margin-bottom: 20px;">Performance by Test Bank</h3>';
        html += '<div class="test-bank-list">';

        Object.values(this.testBanks).forEach(bank => {
            if (bank.attempts.length > 0) {
                const avgScore = bank.attempts.reduce((sum, att) => sum + parseFloat(att.percentage), 0) / bank.attempts.length;
                const bestScore = Math.max(...bank.attempts.map(att => parseFloat(att.percentage)));
                const worstScore = Math.min(...bank.attempts.map(att => parseFloat(att.percentage)));
                const lastAttempt = bank.attempts[bank.attempts.length - 1];
                
                // Determine color based on average score
                let scoreColor = '#dc3545'; // Red for low
                if (avgScore >= 85) scoreColor = '#28a745'; // Green for excellent
                else if (avgScore >= 70) scoreColor = '#17a2b8'; // Blue for good
                else if (avgScore >= 60) scoreColor = '#ffc107'; // Yellow for fair
                
                html += `
                    <div class="test-bank-card" style="cursor: default;">
                        <h3 style="margin-bottom: 12px;">${UI.esc(bank.title)}</h3>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 0.95em;">
                            <p style="margin: 3px 0;">📊 ${bank.attempts.length} attempts</p>
                            <p style="margin: 3px 0; color: ${scoreColor}; font-weight: bold;">⭐ Avg: ${avgScore.toFixed(1)}%</p>
                            <p style="margin: 3px 0; color: #28a745;">🏆 Best: ${bestScore}%</p>
                            <p style="margin: 3px 0; color: #dc3545;">📉 Worst: ${worstScore}%</p>
                        </div>
                        <div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border); font-size: 0.85em; color: var(--text-muted);">
                            <strong>Last:</strong> ${new Date(lastAttempt.date).toLocaleDateString()} - ${lastAttempt.percentage}%
                        </div>
                    </div>
                `;
            }
        });
        
        html += '</div>';

        if (totalAttempts === 0) {
            html += '<p style="text-align: center; padding: 40px; color: var(--text-muted);">No quiz attempts yet. Take a quiz to see your performance!</p>';
        }

        content.innerHTML = html;
    }

    // ============================================
    // TAB NAVIGATION
    // ============================================

    switchTab(tab) {
        // Check if exam is locked
        if (this.examLocked && tab !== 'take') {
            this.showExamWarning();
            return;
        }

        document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        
        // Find and activate the correct tab button
        const tabButtons = document.querySelectorAll('.nav-tab');
        const tabMap = { 'manage': 0, 'study': 1, 'take': 2, 'notes': 3, 'analytics': 4 };
        if (tabButtons[tabMap[tab]]) {
            tabButtons[tabMap[tab]].classList.add('active');
        }
        
        document.getElementById(tab).classList.add('active');

        if (tab === 'analytics') {
            this.updateAnalytics();
        } else if (tab === 'take') {
            this.updateSelectOptions();
        } else if (tab === 'notes') {
            this.updateNotesList();
        } else if (tab === 'study') {
            // Update study mode select options
            const select = document.getElementById('studySelectBank');
            if (select) {
                select.innerHTML = '<option value="">Choose a test bank...</option>';
                Object.keys(this.testBanks).forEach(key => {
                    const bank = this.testBanks[key];
                    if (bank.questions && bank.questions.length > 0) {
                        const option = document.createElement('option');
                        option.value = key;
                        option.textContent = `${bank.title} (${bank.questions.length} questions)`;
                        select.appendChild(option);
                    }
                });
            }
        }
    }

    // ============================================
    // STUDY MODE
    // ============================================

    loadStudyMode() {
        const selected = document.getElementById('studySelectBank').value;
        const container = document.getElementById('studyContainer');
        
        if (selected) {
            this.currentStudyBank = this.testBanks[selected];
            this.studyCards = [...this.currentStudyBank.questions];
            this.currentStudyIndex = 0;
            this.isFlipped = false;
            
            container.style.display = 'block';
            this.renderFlashcard();
        } else {
            container.style.display = 'none';
        }
    }

    renderFlashcard() {
        const card = this.studyCards[this.currentStudyIndex];
        const container = document.getElementById('flashcardContainer');
        
        // Get correct answer text (handle multiple answers)
        let correctAnswer = '';
        if (card.isMultipleChoice) {
            const correctAnswers = Array.isArray(card.correct) ? card.correct : [card.correct];
            correctAnswer = correctAnswers.map(letter => {
                const index = letter.charCodeAt(0) - 65;
                return `${letter}. ${UI.esc(card.options[index])}`;
            }).join('<br><br>');
        } else {
            const correctIndex = card.correct.charCodeAt(0) - 65;
            correctAnswer = UI.esc(card.options[correctIndex]);
        }
        
        container.innerHTML = `
            <div class="flashcard" id="flashcard" onclick="app.flipCard()">
                <div class="flashcard-face flashcard-front">
                    <div>
                        <div style="font-size: 0.8em; opacity: 0.8; margin-bottom: 20px;">QUESTION</div>
                        <div>${UI.esc(card.question)}</div>
                    </div>
                </div>
                <div class="flashcard-face flashcard-back">
                    <div>
                        <div style="font-size: 0.8em; opacity: 0.8; margin-bottom: 15px;">ANSWER</div>
                        <div style="font-size: 1.8em; font-weight: bold; margin-bottom: 20px; line-height: 1.3;">${correctAnswer}</div>
                        <div style="font-size: 1.2em; opacity: 0.9;">(${card.correct})</div>
                    </div>
                </div>
            </div>
        `;
        
        this.updateCardCounter();
        this.updateNavigationButtons();
    }

    flipCard() {
        const flashcard = document.getElementById('flashcard');
        flashcard.classList.toggle('flipped');
        this.isFlipped = !this.isFlipped;
    }

    nextCard() {
        if (this.currentStudyIndex < this.studyCards.length - 1) {
            this.currentStudyIndex++;
            this.isFlipped = false;
            this.renderFlashcard();
        }
    }

    previousCard() {
        if (this.currentStudyIndex > 0) {
            this.currentStudyIndex--;
            this.isFlipped = false;
            this.renderFlashcard();
        }
    }

    shuffleStudyCards() {
        this.studyCards = this.shuffleArray([...this.currentStudyBank.questions]);
        this.currentStudyIndex = 0;
        this.isFlipped = false;
        this.renderFlashcard();
        this.showToast('Cards shuffled.', 'info');
    }

    exitStudyMode() {
        document.getElementById('studySelectBank').value = '';
        document.getElementById('studyContainer').style.display = 'none';
    }

    updateCardCounter() {
        const counter = document.getElementById('cardCounter');
        counter.textContent = `Card ${this.currentStudyIndex + 1} of ${this.studyCards.length}`;
    }

    updateNavigationButtons() {
        const prevBtn = document.getElementById('prevBtn');
        const nextBtn = document.getElementById('nextBtn');
        
        prevBtn.disabled = this.currentStudyIndex === 0;
        nextBtn.disabled = this.currentStudyIndex === this.studyCards.length - 1;
        
        prevBtn.style.opacity = prevBtn.disabled ? '0.5' : '1';
        nextBtn.style.opacity = nextBtn.disabled ? '0.5' : '1';
    }

    async clearExamStats() {
        if (!await this.ask('Are you sure you want to delete ALL Exam statistics? This cannot be undone!')) {
            return;
        }

        Object.values(this.testBanks).forEach(bank => {
            if (bank.attempts) {
                bank.attempts = [];
            }
        });

        this.saveData();
        this.updateAnalytics();
        this.showToast('Statistics cleared. Finish a quiz to start new records.', 'success');
    }

    highlightActiveTab() {
        // Add visual indicator that exam is locked
        const takeTab = document.querySelector('.nav-tab:nth-child(3)'); // Exam Mode tab
        if (takeTab) {
            takeTab.style.animation = 'pulse 2s infinite';
            takeTab.style.boxShadow = '0 0 20px rgba(220, 53, 69, 0.6)';
        }
    }

    removeTabHighlight() {
        // Remove visual indicator
        const takeTab = document.querySelector('.nav-tab:nth-child(3)'); // Exam Mode tab
        if (takeTab) {
            takeTab.style.animation = '';
            takeTab.style.boxShadow = '';
        }
    }

    showExamWarning() {
        UI.alert({
            title: 'Exam ongoing',
            message: 'Please stay focused on your exam. You cannot access other features until you complete, save, or exit the exam.',
            icon: '⚠️',
            okText: 'OK, continue exam'
        });
    }

    // ============================================
    // GEMINI AI INTEGRATION
    // ============================================

    showGeminiModal() {
        // Check if exam is ongoing
        if (this.examLocked) {
            this.showExamWarning();
            return;
        }
        
        document.getElementById('geminiModal').classList.add('active');
        document.body.classList.add('modal-open');
        document.getElementById('geminiResult').style.display = 'none';
        document.getElementById('geminiOutput').value = '';
        document.getElementById('geminiInitialButtons').style.display = 'block';
        document.getElementById('geminiResultButtons').style.display = 'none';
        document.getElementById('filePreview').style.display = 'none';
        document.getElementById('geminiFile').value = '';
        this.uploadedFileData = null;

        // Re-enable controls
        document.getElementById('geminiCount').disabled = false;
        document.getElementById('geminiDifficulty').disabled = false;
        document.getElementById('geminiCount').style.opacity = '1';
        document.getElementById('geminiDifficulty').style.opacity = '1';
        document.getElementById('geminiCount').style.cursor = 'pointer';
        document.getElementById('geminiDifficulty').style.cursor = 'pointer';
    }

    async handleQuestionCountChange() {
        const select = document.getElementById('geminiCount');
        
        if (select.value === 'custom') {
            const customCount = await UI.prompt({
                title: 'Number of questions',
                label: 'How many questions (1-50)?',
                value: '10', type: 'number', inputMode: 'numeric', min: 1, max: 50, icon: '🔢',
                validate: (v) => (/^\d+$/.test(v.trim()) && +v >= 1 && +v <= 50) ? null : 'Enter a whole number from 1 to 50.'
            });
            
            if (customCount === null) {
                // User cancelled, reset to 10
                select.value = '10';
                return;
            }
            
            const count = parseInt(customCount);
            
            if (isNaN(count) || count < 1 || count > 50) {
                this.showToast('Enter a whole number from 1 to 50.', 'warning');
                select.value = '10';
                return;
            }
            
            // Create and add custom option
            const existingCustom = select.querySelector('option[data-custom="true"]');
            if (existingCustom) {
                existingCustom.remove();
            }
            
            const customOption = document.createElement('option');
            customOption.value = count;
            customOption.textContent = `${count} questions (custom)`;
            customOption.setAttribute('data-custom', 'true');
            customOption.selected = true;
            
            // Insert before "Custom..." option
            const customPlaceholder = select.querySelector('option[value="custom"]');
            select.insertBefore(customOption, customPlaceholder);
        }
    }

    async handleFileUpload() {
        const fileInput = document.getElementById('geminiFile');
        const file = fileInput.files[0];
        
        if (!file) return;

        const allowed = ['application/pdf', 'text/plain', 'image/jpeg', 'image/png'];
        if (!allowed.includes(file.type)) {
            this.showToast('Unsupported file type. Choose a PDF, TXT, JPG, or PNG file.', 'error');
            fileInput.value = '';
            return;
        }
        if (file.size > 4 * 1024 * 1024) {
            this.showToast('File is too large (4 MB max). Choose a smaller file.', 'error');
            fileInput.value = '';
            return;
        }
        
        this.showLoading('Processing file...');
        
        try {
            const fileType = file.type;
            const fileName = file.name;
            
            document.getElementById('fileName').textContent = fileName;
            document.getElementById('filePreview').style.display = 'block';
            
            // Read file as base64
            const base64Data = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => {
                    const result = reader.result;
                    // Remove data URL prefix to get pure base64
                    const base64 = result.split(',')[1];
                    resolve(base64);
                };
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
            
            // Store file data for API call
            this.uploadedFileData = {
                mimeType: fileType,
                data: base64Data,
                name: fileName
            };
            // Disable number of questions, question length, and difficulty when file is uploaded
            document.getElementById('geminiCount').disabled = true;
            document.getElementById('geminiLength').disabled = true;
            document.getElementById('geminiDifficulty').disabled = true;
            document.getElementById('geminiCount').style.opacity = '0.5';
            document.getElementById('geminiLength').style.opacity = '0.5';
            document.getElementById('geminiDifficulty').style.opacity = '0.5';
            document.getElementById('geminiCount').style.cursor = 'not-allowed';
            document.getElementById('geminiLength').style.cursor = 'not-allowed';
            document.getElementById('geminiDifficulty').style.cursor = 'not-allowed';
            this.hideLoading();
            this.showToast('File ready. Choose your options, then generate.', 'success');
            
        } catch (error) {
            this.hideLoading();
            console.error('File upload error:', error);
            this.showToast('Could not read that file. It may be damaged. Try another file.', 'error');
            this.clearUploadedFile();
        }
    }

    clearUploadedFile() {
        document.getElementById('geminiFile').value = '';
        document.getElementById('filePreview').style.display = 'none';
        this.uploadedFileData = null;
        
        // Re-enable number of questions, question length, and difficulty
        document.getElementById('geminiCount').disabled = false;
        document.getElementById('geminiLength').disabled = false;
        document.getElementById('geminiDifficulty').disabled = false;
        document.getElementById('geminiCount').style.opacity = '1';
        document.getElementById('geminiLength').style.opacity = '1';
        document.getElementById('geminiDifficulty').style.opacity = '1';
        document.getElementById('geminiCount').style.cursor = 'pointer';
        document.getElementById('geminiLength').style.cursor = 'pointer';
        document.getElementById('geminiDifficulty').style.cursor = 'pointer';
        
        this.showToast('File removed.', 'info');
    }

    closeGeminiModal() {
        document.getElementById('geminiModal').classList.remove('active');
        document.body.classList.remove('modal-open');
    }

    async generateWithGemini() {
        if (!this.requireOnline('AI generation')) return;
        const topic = document.getElementById('geminiTopic').value.trim();
        const count = document.getElementById('geminiCount').value;
        const difficulty = document.getElementById('geminiDifficulty').value;
        const length = document.getElementById('geminiLength').value;

        if (!topic && !this.uploadedFileData) {
            this.flag('geminiTopic', 'Enter a topic or upload a file. Example: Network basics.');
            return;
        }

        this.setGeminiBusy(true);

        try {
            const requestBody = {
                topic: topic,
                count: parseInt(count, 10),
                difficulty: difficulty,
                length: length
            };
            if (this.uploadedFileData) {
                requestBody.fileData = { mimeType: this.uploadedFileData.mimeType, data: this.uploadedFileData.data };
            }

            const headers = { 'Content-Type': 'application/json' };
            if (this.isLoggedIn && auth.currentUser) {
                try { headers.Authorization = 'Bearer ' + await auth.currentUser.getIdToken(); } catch (e) { /* guest-style request */ }
            }

            
            // Call Netlify Function instead of direct API
            const response = await fetch('/.netlify/functions/generate-questions', {
                method: 'POST',
                headers: headers,
                body: JSON.stringify(requestBody)
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                const err = new Error(errorData.error || 'AI request failed');
                err.status = response.status;
                throw err;
            }

            const data = await response.json();

            if (data.questions) {
                let generatedText = data.questions;

                // Clean up markdown formatting
                generatedText = generatedText.replace(/```[\s\S]*?\n/g, '');
                generatedText = generatedText.replace(/```/g, '');
                generatedText = generatedText.trim();

                // Check completion
                const questionCount = (generatedText.match(/^\d+:/gm) || []).length;

                if (questionCount < parseInt(count)) {
                    this.showToast(`Generated ${questionCount} of ${count} questions. Review them, or generate again for the rest.`, 'warning');
                }

                document.getElementById('geminiOutput').value = generatedText;
                document.getElementById('geminiResult').style.display = 'block';

                // Switch button sections
                document.getElementById('geminiInitialButtons').style.display = 'none';
                document.getElementById('geminiResultButtons').style.display = 'block';

                this.setGeminiBusy(false);
                this.showToast('Questions ready. Review them, then add them to a test bank.', 'success');
            } else {
                console.error('Unexpected response structure:', data);
                throw new Error('No questions in response');
            }
        } catch (error) {
            console.error('Generation Error:', error);
            this.setGeminiBusy(false);
            let text;
            if (!navigator.onLine || error instanceof TypeError) text = 'Could not reach the AI. You are offline or the connection is weak. Check your internet, then try again.';
            else if (error.status === 401) text = 'AI generation is for logged-in users. Log in, then try again.';
            else if (error.status === 413) text = 'Your file is too large. Choose one under 4 MB, then try again.';
            else if (error.status === 429) text = 'The AI is busy right now. Wait a minute, then try again.';
            else if (error.status === 400) text = error.message;
            else if (error.status === 403) text = 'This site is not allowed to use AI right now. The site owner needs to check the settings.';
            else text = 'The AI had a problem on our side. Try again in a moment.';
            this.showGeminiError(text);
        }
    }

    setGeminiBusy(busy) {
        const sk = document.getElementById('geminiSkeleton');
        const err = document.getElementById('geminiError');
        const btn = document.querySelector('#geminiInitialButtons button');
        if (sk) sk.style.display = busy ? 'block' : 'none';
        if (err) { err.style.display = 'none'; err.innerHTML = ''; }
        if (btn) { btn.disabled = busy; btn.textContent = busy ? 'Generating…' : '🤖 Generate Questions'; }
        if (busy && sk) sk.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    showGeminiError(text) {
        const err = document.getElementById('geminiError');
        if (!err) { this.showToast(text, 'error'); return; }
        err.innerHTML = this.errorState({ title: 'Could not generate questions', text, label: 'Try again', onclick: 'app.generateWithGemini()' });
        err.style.display = 'block';
    }

    useGeminiQuestions() {
        const generatedText = document.getElementById('geminiOutput').value;
        document.getElementById('questionsInput').value = generatedText;
        this.closeGeminiModal();
        
        // Always show questions input when adding generated questions
        document.getElementById('questionsInputGroup').style.display = 'block';
        
        // Scroll to questions input
        document.getElementById('questionsInput').scrollIntoView({ behavior: 'smooth', block: 'center' });
        
        this.showToast('Questions added. Enter a title, then save the test bank.', 'success');
    }

    async clearQuestionsInput() {
        const questionsInput = document.getElementById('questionsInput').value.trim();
        
        if (!questionsInput) {
            // Already empty, just hide
            document.getElementById('questionsInputGroup').style.display = 'none';
            return;
        }
        
        if (await this.ask('Clear all questions in the input box?')) {
            document.getElementById('questionsInput').value = '';
            document.getElementById('questionsInputGroup').style.display = 'none';
            this.showToast('Questions cleared.', 'info');
        }
    }

    async clearEditQuestionsInput() {
        const editQuestionsInput = document.getElementById('editQuestionsInput').value.trim();
        
        if (!editQuestionsInput) {
            // Already empty, do nothing
            return;
        }
        
        if (await this.ask('Clear questions in this input box?')) {
            document.getElementById('editQuestionsInput').value = '';
            this.handleEditQuestionsInputChange(); // Update save button state
            this.showToast('Questions cleared.', 'info');
        }
    }

    async clearGeminiQuestions() {
        if (await this.ask('Are you sure you want to clear the generated questions?')) {
            document.getElementById('geminiOutput').value = '';
            document.getElementById('geminiResult').style.display = 'none';
            
            // Switch back to generate button
            document.getElementById('geminiInitialButtons').style.display = 'block';
            document.getElementById('geminiResultButtons').style.display = 'none';
            
            this.showToast('Questions cleared.', 'info');
        }
    }

    async regenerateQuestions() {
        if (await this.ask('Regenerate questions with the same settings?')) {
            // Clear previous output first
            document.getElementById('geminiOutput').value = '';
            
            // Call generate again with existing settings
            await this.generateWithGemini();
        }
    }

    // ============================================
    // FIXED USER AUTHENTICATION METHODS
    // Replace these in your script.js
    // ============================================

    // ============================================
    // BOOT + AUTH STATE
    // ============================================

    boot() {
        this.registerServiceWorker();

        const hasFirebase = typeof firebase !== 'undefined' && typeof auth !== 'undefined';
        if (!hasFirebase) {
            // Firebase SDK unavailable (blocked or offline on first visit): guests can still work
            if (authManager.isGuest()) {
                this.handleGuest();
            } else {
                window.location.replace('login.html');
            }
            return;
        }

        auth.onAuthStateChanged((user) => {
            if (user) {
                this.handleUserLogin(user);
            } else if (this.wasLoggedIn && !this.loggingOut) {
                // Signed out behind our back (session ended, password changed, other device)
                this.dataLoaded = false;
                this.hideSplash();
                this.showSessionExpired();
            } else if (authManager.isGuest()) {
                this.handleGuest();
            } else {
                // Not logged in and not a guest: the login page is the front door
                window.location.replace('login.html');
            }
        });
    }

    registerServiceWorker() {
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker not registered:', err));
            });
        }
    }

    hideSplash() {
        const splash = document.getElementById('bootSplash');
        if (splash) splash.remove();
    }

    renderAll() {
        this.updateTestBankList();
        this.updateSelectOptions();
        this.updateNotesList();
        this.updateAnalytics();
    }

    handleGuest() {
        this.currentUser = null;
        this.isLoggedIn = false;
        this.dataLoaded = true;
        this.testBanks = {};
        this.notes = {};
        this.loadData();
        this.loadNotes();
        this.showAuthInterface();
        this.renderAll();
        this.hideSplash();
    }

    async handleUserLogin(user) {
        this.currentUser = user;
        this.isLoggedIn = true;
        this.wasLoggedIn = true;
        this.dataLoaded = false;
        dbManager.setUser(user.uid);
        this.showUserInterface();
        this.hideSplash();            // show the page shell, sections show skeletons until data arrives
        this.updateOnlineState();
        await this.loadUserData();
        this.syncProfileEmail(user);

        let flash = null;
        try { flash = sessionStorage.getItem('qm_flash'); sessionStorage.removeItem('qm_flash'); } catch (e) { /* ignore */ }
        if (flash) this.showToast(flash, 'success');
    }

    showUserInterface() {
        const show = (id, display) => { const el = document.getElementById(id); if (el) el.style.display = display; };
        show('desktopAuthButtons', 'none');
        show('desktopUserMenu', 'flex');
        show('mobileAuthButtons', 'none');
        show('mobileUserMenu', 'flex');

        authManager.getCurrentUsername().then((username) => {
            ['desktopUsername', 'mobileUsername'].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.textContent = username;
            });
        });
    }

    showAuthInterface() {
        const show = (id, display) => { const el = document.getElementById(id); if (el) el.style.display = display; };
        show('desktopAuthButtons', 'flex');
        show('desktopUserMenu', 'none');
        show('mobileAuthButtons', 'block');
        show('mobileUserMenu', 'none');
    }

    async loadUserData() {
        this.showSkeletons();
        try {
            this.testBanks = this.normalizeBanks(await dbManager.loadTestBanks());
            this.notes = this.normalizeNotes(await dbManager.loadNotes());
            this.dataLoaded = true;
            this.renderAll();
            this.mirrorToDevice();
        } catch (error) {
            console.error('Load user data error:', error);
            const mirror = this.readMirror();
            if (mirror && !navigator.onLine) {
                // Offline: keep the last known content on screen
                this.testBanks = this.normalizeBanks(mirror.banks);
                this.notes = this.normalizeNotes(mirror.notes);
                this.dataLoaded = true;
                this.renderAll();
                return;
            }
            // dataLoaded stays false so an empty list can never overwrite the cloud copy
            const d = this.describeError(error, 'load your data');
            if (d.kind === 'session') { this.showSessionExpired(); return; }
            const block = this.errorState({
                title: 'Could not load your data',
                text: d.kind === 'network'
                    ? 'You are offline or the connection is weak. Your data is safe. Check your internet, then retry.'
                    : 'Something went wrong on our side. Your data is safe. Try again in a moment.',
                label: 'Try again',
                onclick: 'app.retryLoad()'
            });
            ['testBankList', 'notesList', 'analyticsContent'].forEach((id) => { const el = document.getElementById(id); if (el) el.innerHTML = block; });
        }
    }

    retryLoad() {
        return this.loadUserData();
    }

    // Keeps the stored email in step after the user confirms an email change
    syncProfileEmail(user) {
        if (!navigator.onLine || !user.email) return;
        db.collection('users').doc(user.uid).set({ email: user.email }, { merge: true }).catch(() => {});
    }

    // ============================================
    // ACCOUNT MODAL
    // ============================================

    showUserModal() {
        if (this.examLocked) {
            this.showExamWarning();
            return;
        }
        const user = auth.currentUser;
        if (!user) return;

        this.switchUserTab('username');
        ['newUsername', 'currentPassword', 'newPassword', 'confirmNewPassword'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) { el.value = ''; if (el.type === 'text' && id !== 'newUsername') el.type = 'password'; }
        });
        ['newPasswordMessage', 'confirmNewPasswordMessage'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) { el.textContent = ''; el.className = 'input-message'; }
        });

        const emailInput = document.getElementById('accountEmail');
        const emailBtn = document.getElementById('changeEmailBtn');
        const hint = document.getElementById('accountEmailHint');
        emailInput.value = user.email || '';
        this.unflag('accountEmail');
        const passwordUser = authManager.hasPasswordLogin();
        emailInput.readOnly = !passwordUser;
        emailBtn.style.display = passwordUser ? '' : 'none';
        if (!passwordUser) {
            hint.textContent = 'Your email comes from Google. To change it, update your Google account.';
        } else if ((user.email || '').endsWith('@quizmaster.app')) {
            hint.textContent = 'This is an old sign-in address that cannot receive emails. Enter a real email, like a Gmail address, to use for login and password resets.';
        } else {
            hint.textContent = user.emailVerified ? 'Verified. Use this email to log in.' : 'Not verified yet. Open the link we emailed you.';
        }
        const pwForm = document.getElementById('passwordForm');
        const pwNote = document.getElementById('passwordGoogleNote');
        if (pwForm && pwNote) { pwForm.style.display = passwordUser ? '' : 'none'; pwNote.style.display = passwordUser ? 'none' : ''; }
        authManager.getCurrentUsername().then((name) => { document.getElementById('newUsername').value = name; });

        document.getElementById('userModal').classList.add('active');
        document.body.classList.add('modal-open');
        this.closeMobileMenu();
    }

    switchUserTab(tab) {
        const map = { username: 'usernameTab', password: 'passwordTab', danger: 'dangerTab' };
        Object.keys(map).forEach((key) => {
            document.getElementById(map[key] + 'Content').style.display = key === tab ? 'block' : 'none';
            const btn = document.getElementById(map[key] + 'Btn');
            btn.classList.toggle('active', key === tab);
            btn.setAttribute('aria-selected', String(key === tab));
        });
    }

    closeUserModal() {
        document.getElementById('userModal').classList.remove('active');
        document.body.classList.remove('modal-open');
    }

    // ============================================
    // MOBILE MENU
    // ============================================

    toggleMobileMenu() {
        const overlay = document.getElementById('mobileMenuOverlay');
        if (!overlay) return;
        if (overlay.classList.contains('active')) this.closeMobileMenu();
        else {
            overlay.classList.add('active');
            const hb = document.getElementById('hamburgerBtn');
            if (hb) { hb.classList.add('active'); hb.setAttribute('aria-expanded', 'true'); }
        }
    }

    closeMobileMenu() {
        const overlay = document.getElementById('mobileMenuOverlay');
        const hb = document.getElementById('hamburgerBtn');
        if (overlay) overlay.classList.remove('active');
        if (hb) { hb.classList.remove('active'); hb.setAttribute('aria-expanded', 'false'); }
    }

    // ============================================
    // PASSWORD FIELDS
    // ============================================

    togglePasswordVisibility(inputId) {
        const input = document.getElementById(inputId);
        if (!input) return;
        const icon = input.parentElement.querySelector('.eye-icon');
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        if (icon) icon.textContent = show ? '🙈' : '👁️';
    }

    validatePassword(inputId) {
        const input = document.getElementById(inputId);
        const message = document.getElementById(inputId + 'Message');
        if (!input || !message) return;
        if (!input.value) { message.textContent = ''; message.className = 'input-message'; return; }

        const res = authManager.checkPassword(input.value);
        const missing = [];
        if (!res.checks.length) missing.push('8+ characters');
        if (!res.checks.upper) missing.push('an uppercase letter');
        if (!res.checks.lower) missing.push('a lowercase letter');
        if (!res.checks.number) missing.push('a number');
        if (!res.checks.special) missing.push('a symbol');
        if (!res.checks.noSpaces) missing.push('no spaces');
        if (!res.checks.notCommon) missing.push('a less common password');

        if (res.valid) {
            message.textContent = `✅ ${res.label} password`;
            message.className = 'input-message success';
        } else {
            message.textContent = `❌ Needs: ${missing.join(', ')}`;
            message.className = 'input-message error';
        }
    }

    validateConfirmPassword() {
        const pw = document.getElementById('newPassword');
        const confirmEl = document.getElementById('confirmNewPassword');
        const message = document.getElementById('confirmNewPasswordMessage');
        if (!pw || !confirmEl || !message) return;
        if (!confirmEl.value) { message.textContent = ''; message.className = 'input-message'; return; }
        const same = pw.value === confirmEl.value;
        message.textContent = same ? '✅ Passwords match' : '❌ Passwords do not match';
        message.className = 'input-message ' + (same ? 'success' : 'error');
    }

    // ============================================
    // ACCOUNT ACTIONS
    // ============================================

    async logoutUser() {
        if (this.examLocked) {
            this.showExamWarning();
            return;
        }
        const ok = await UI.confirm({ title: 'Log out?', message: 'You will need to log in again to see your cloud data.', confirmText: 'Log out', icon: '🚪' });
        if (!ok) return;

        this.showLoading('Logging out...');
        try {
            this.loggingOut = true;
            await authManager.signOut();
            authManager.endGuest();
            try { sessionStorage.setItem('qm_flash_login', 'You are logged out. Your data is saved in your account. Log in any time to pick up where you left off.'); } catch (e) { /* ignore */ }
            window.location.replace('login.html');
        } catch (error) {
            this.hideLoading();
            this.showToast('Could not log out. Check your connection and try again.', 'error');
        }
    }

    async changeEmail() {
        const input = document.getElementById('accountEmail');
        const next = input.value.trim().toLowerCase();
        const problem = authManager.validateEmail(next);
        if (problem) { this.flag('accountEmail', problem); return; }
        if (next === (auth.currentUser.email || '').toLowerCase()) { this.flag('accountEmail', 'This is already your email. Enter a new one.'); return; }
        if (next.endsWith('@quizmaster.app')) { this.flag('accountEmail', 'Use a real email you can open, like a Gmail address.'); return; }
        if (!this.requireOnline('Changing your email')) return;

        const password = await UI.prompt({
            title: 'Confirm it is you',
            message: 'Enter your current password to change your email.',
            label: 'Current password',
            type: 'password',
            confirmText: 'Send confirmation',
            icon: '🔒',
            validate: (v) => (v ? null : 'Enter your current password.')
        });
        if (!password) return;

        this.showLoading('Sending confirmation...');
        try {
            const old = auth.currentUser.email;
            await authManager.changeEmail(next, password);
            this.hideLoading();
            await UI.alert({
                title: 'Check your new inbox',
                icon: '📬',
                message: `We sent a confirmation link to ${next}.\n\nYour email changes after you open it. Until then, keep logging in with ${old}. After it changes, log in with ${next}.`,
                okText: 'Got it'
            });
        } catch (error) {
            this.hideLoading();
            if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') this.showToast(error.message, 'error');
            else if (error.code === 'auth/email-already-in-use') this.flag('accountEmail', 'That email already has an account. Use a different one.');
            else if (error.code === 'app/validation') this.flag('accountEmail', error.message);
            else this.showToast(error.message || 'Could not change your email. Try again in a moment.', 'error');
        }
    }

    async updateUsername() {
        const input = document.getElementById('newUsername');
        const name = input.value.trim();
        if (!name) { this.flag('newUsername', 'Enter a display name, 3 to 40 characters.'); return; }

        this.showLoading('Saving...');
        try {
            const saved = await authManager.updateUsername(name);
            ['desktopUsername', 'mobileUsername'].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.textContent = saved;
            });
            this.hideLoading();
            this.showToast('Display name saved. It now shows in the header.', 'success');
        } catch (error) {
            this.hideLoading();
            this.showToast(error.message, 'error');
        }
    }

    async updatePassword() {
        const current = document.getElementById('currentPassword').value;
        const next = document.getElementById('newPassword').value;
        const confirmNext = document.getElementById('confirmNewPassword').value;

        let bad = false;
        if (!current) bad = !this.flag('currentPassword', 'Enter your current password.') || bad;
        if (!next) bad = !this.flag('newPassword', 'Enter a new password.') || bad;
        if (!confirmNext) bad = !this.flag('confirmNewPassword', 'Re-type the new password.') || bad;
        if (bad) return;
        if (next !== confirmNext) { this.flag('confirmNewPassword', 'Passwords do not match. Re-type the new password.'); return; }

        this.showLoading('Updating password...');
        try {
            await authManager.updatePassword(current, next);
            this.hideLoading();
            this.showToast('Password changed. Use the new one the next time you log in.', 'success');
            ['currentPassword', 'newPassword', 'confirmNewPassword'].forEach((id) => { document.getElementById(id).value = ''; });
            ['newPasswordMessage', 'confirmNewPasswordMessage'].forEach((id) => {
                const el = document.getElementById(id);
                el.textContent = ''; el.className = 'input-message';
            });
        } catch (error) {
            this.hideLoading();
            this.showToast(error.message, 'error');
        }
    }

    async confirmDeleteAccount() {
        const confirmed = await UI.confirm({
            title: 'Delete your account?',
            message: 'This cannot be undone. All your test banks, notes, saved quizzes, and attempts will be permanently deleted.',
            confirmText: 'Continue',
            danger: true
        });
        if (!confirmed) return;

        let password = '';
        if (authManager.hasPasswordLogin()) {
            password = await UI.prompt({
                title: 'Confirm with your password',
                label: 'Password',
                type: 'password',
                confirmText: 'Delete account',
                icon: '🔒',
                danger: true,
                validate: (v) => (v ? null : 'Enter your password.')
            });
            if (!password) return;
        }

        this.showLoading('Deleting account...');
        try {
            await authManager.deleteAccount(password);
            this.hideLoading();
            this.closeUserModal();
            authManager.endGuest();
            try { sessionStorage.setItem('qm_flash_login', 'Your account and all its data were deleted. You can create a new account any time.'); } catch (e) { /* ignore */ }
            window.location.replace('login.html');
        } catch (error) {
            this.hideLoading();
            this.showToast(error.message, 'error');
        }
    }

    setupAutoSaveOnUnload() {
        window.addEventListener('beforeunload', (e) => {
            // Warn only while a quiz without a timer is running
            if (this.quizState.isActive && !this.quizState.timeLimit) {
                e.preventDefault();
                e.returnValue = '';
                this.autoSaveQuizProgress();
            }
        });
    }

    autoSaveQuizProgress() {
        try {
            const selectedBank = document.getElementById('selectBank')?.value;
            if (!selectedBank || !this.quizState.isActive) return;

            const savedQuizzes = JSON.parse(localStorage.getItem('savedQuizzes') || '{}');
            savedQuizzes[selectedBank] = {
                currentIndex: this.quizState.currentIndex,
                answers: this.quizState.answers,
                startTime: this.quizState.startTime,
                immediateMode: this.quizState.immediateMode,
                questions: this.currentQuestions,
                totalQuestions: this.currentQuestions.length,
                savedAt: new Date().toISOString()
            };
            localStorage.setItem('savedQuizzes', JSON.stringify(savedQuizzes));
        } catch (error) {
            console.error('Auto-save error:', error);
        }
    }
}

const app = new QuizMasterApp();
app.boot();
