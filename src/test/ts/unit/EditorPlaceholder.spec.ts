import { expect } from 'chai';

declare const require: any;

let mutationObserverCallbacks: Array<() => void> = [];

function FakeMutationObserver(callback: () => void) {
    mutationObserverCallbacks.push(callback);
    return {
        observe: () => undefined,
        disconnect: () => undefined,
    };
}

class FakeMathfield {
    public selection = { ranges: [[0, 0]], direction: 'none' };
    public delayedInput = false;
    public selectionOverlay: any = null;
    public shadowStyle: any = null;
    public selectedElement = {
        getBoundingClientRect: () => ({
            bottom: 30,
            height: 20,
            left: 10,
            right: 30,
            top: 10,
            width: 20,
        }),
    };
    public contentElement = {
        getBoundingClientRect: () => ({
            bottom: 30,
            left: 0,
            right: 100,
            top: 0,
        }),
        prepend: (element: any) => {
            this.selectionOverlay = element;
        },
    };
    public shadowRoot = {
        appendChild: (element: any) => {
            this.shadowStyle = element;
        },
        querySelector: (selector: string) => {
            if (selector === '.ML__selected') {
                return this.selectedElement;
            }
            if (selector === '[part="content"]') {
                return this.contentElement;
            }
            if (selector === '.ML__selection') {
                return this.selectionOverlay;
            }
            return null;
        },
    };
    public inlineShortcuts = {};
    private listeners: Record<string, Array<(event?: any) => void>> = {};

    public addEventListener(type: string, listener: (event?: any) => void) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(listener);
    }

    public dispatch(type: string, event: any = {}) {
        if (type === 'pointerdown') {
            this.selection = { ranges: [[0, 0]], direction: 'none' };
        }
        (this.listeners[type] || []).forEach((listener) => listener(event));
    }

    public insert() {
        this.selection = { ranges: [[1, 2]], direction: 'none' };
        this.dispatch('input');
        if (this.delayedInput) {
            setTimeout(() => this.dispatch('input'), 0);
        }
        return true;
    }

    public getValue() {
        return '';
    }
}

function loadEditorMethods(
    onMessage: (content: any, origin: string) => void = () => undefined,
    onReady?: (callback: () => void) => void
) {
    const fs = require('fs');
    const vm = require('vm');
    let options: any;
    mutationObserverCallbacks = [];

    const context = {
        MathLive: {
            renderMathInElement: (element: any) => {
                element.innerHTML = '<span class="ML__latex">rendered fraction</span>';
            },
            renderMathInDocument: () => undefined,
        },
        MathfieldElement() {
            return new FakeMathfield();
        },
        MutationObserver: FakeMutationObserver,
        Vue(value) {
            options = value;
            return value;
        },
        document: {
            readyState: onReady ? 'loading' : 'complete',
            addEventListener: (name: string, callback: () => void) => {
                onReady?.(() => {
                    context.document.readyState = 'complete';
                    callback();
                });
            },
            createElement: () => ({ className: '', style: {} }),
            getElementById: () => ({ appendChild: () => undefined }),
        },
        setTimeout: (callback) => setTimeout(callback, 0),
        window: {
            addEventListener: () => undefined,
            parent: { postMessage: onMessage },
        },
    };

    vm.runInNewContext(
        fs.readFileSync('src/demo/html/editor/js/script.js', 'utf8'),
        context
    );

    return options.methods;
}

describe('Equation editor placeholder interaction', () => {
    it('ignores messages that do not contain equation editor parameters', () => {
        const methods = loadEditorMethods();
        const editor = { currentGroup: ['existing'], latex: 'x' };
        for (const data of [null, 'unrelated', {}, { type: 'keyboard' }]) {
            methods.getParams.call(editor, { data });
        }
        expect(editor).to.deep.equal({ currentGroup: ['existing'], latex: 'x' });
    });

    it('waits for DOM readiness before sending the rendered formula', () => {
        let content: any;
        let ready: () => void;
        const methods = loadEditorMethods((message) => { content = message; }, (callback) => { ready = callback; });
        const editor = { latex: '\\frac{1}{2}', sendLatex: methods.sendLatex };
        editor.sendLatex();
        expect(content).to.equal(undefined);
        ready();
        expect(content.html).to.equal('<span class="ML__latex">rendered fraction</span>');
        expect(content.latex).to.equal('\\frac{1}{2}');
    });

    it('sends rendered HTML and original LaTeX using the public renderer', () => {
        let content: any;
        const methods = loadEditorMethods((message) => { content = message; });
        methods.sendLatex.call({ latex: '\\frac{1}{2}' });
        expect(content).to.deep.equal({
            mceAction: 'equation-update',
            latex: '\\frac{1}{2}',
            html: '<span class="ML__latex">rendered fraction</span>',
        });
    });

    it('pins every editor and demo MathLive asset to the compatible dependency version', () => {
        const fs = require('fs');
        const packageData = JSON.parse(fs.readFileSync('package.json', 'utf8'));
        expect(packageData.dependencies['@naviedu/mathlive']).to.equal('0.112.1');
        expect(packageData.dependencies.mathlive).to.equal(undefined);
        for (const file of [
            'src/demo/html/editor/equation_editor.html',
            'src/demo/html/index.html',
            'src/demo/html/v6.html',
            'src/demo/ts/Demo.ts',
        ]) {
            const source = fs.readFileSync(file, 'utf8');
            const assets = source.match(/https:\/\/unpkg\.com\/@naviedu\/mathlive@[^'"\s]+/g);
            expect(assets, file).not.to.equal(null);
            for (const asset of assets) {
                expect(asset, file).to.contain('@naviedu/mathlive@' + packageData.dependencies['@naviedu/mathlive'] + '/');
            }
        }
    });

    it('inserts a thin space with Ctrl+Space', () => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();
        const commands: any[] = [];
        state.mathField.executeCommand = (command) => commands.push(command);
        let prevented = 0;
        let stopped = 0;

        state.mathField.dispatch('keydown', {
            code: 'Space',
            ctrlKey: true,
            preventDefault: () => prevented++,
            stopImmediatePropagation: () => stopped++,
        });

        expect(commands).to.deep.equal([['insert', '\\,']]);
        expect(prevented).to.equal(1);
        expect(stopped).to.equal(1);
    });

    it('stretches SVG accents across the full base inside MathLive shadow DOM', () => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();

        expect(state.mathField.shadowStyle.textContent).to.contain(
            '.ML__latex .ML__center:has(.ML__stretchy)'
        );
        expect(state.mathField.shadowStyle.textContent).to.contain(
            'width: 100% !important'
        );
        expect(state.mathField.shadowStyle.textContent).to.contain(
            'margin-left: 0 !important'
        );
    });

    it('keeps a newly inserted placeholder editable after clicking it', () => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            insert: methods.insert,
            restorePlaceholderHighlight: methods.restorePlaceholderHighlight,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();
        state.insert({ latex: '\\widehat{#?}' });

        state.mathField.dispatch('pointerdown', {
            clientX: 20,
            clientY: 15,
        });
        state.mathField.dispatch('click');

        expect(state.mathField.selection).to.deep.equal({
            ranges: [[1, 2]],
            direction: 'none',
        });
    });

    it('renders a fallback highlight when MathLive omits an accent selection overlay', () => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            insert: methods.insert,
            restorePlaceholderHighlight: methods.restorePlaceholderHighlight,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();
        state.insert({ latex: '\\widehat{#?}' });

        expect(state.mathField.selectionOverlay).to.include({
            className: 'ML__selection',
        });
        expect(state.mathField.selectionOverlay.style).to.include({
            height: '19px',
            left: '10px',
            position: 'absolute',
            top: '10px',
            width: '20px',
        });
    });

    it('reselects a widehat placeholder with ArrowRight from before it', () => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            insert: methods.insert,
            restorePlaceholderHighlight: methods.restorePlaceholderHighlight,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();
        state.insert({ latex: '\\widehat{#?}' });
        state.mathField.selection = { ranges: [[0, 0]], direction: 'none' };

        const event = {
            key: 'ArrowRight',
            preventDefault: () => undefined,
            stopPropagation: () => undefined,
        };
        state.mathField.dispatch('keydown', event);

        expect(state.mathField.selection).to.deep.equal({
            ranges: [[1, 2]],
            direction: 'none',
        });
    });

    it('reselects a widehat placeholder with ArrowLeft from after it', () => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            insert: methods.insert,
            restorePlaceholderHighlight: methods.restorePlaceholderHighlight,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();
        state.insert({ latex: '\\widehat{#?}' });
        state.mathField.selection = { ranges: [[3, 3]], direction: 'none' };

        const event = {
            key: 'ArrowLeft',
            preventDefault: () => undefined,
            stopPropagation: () => undefined,
        };
        state.mathField.dispatch('keydown', event);

        expect(state.mathField.selection).to.deep.equal({
            ranges: [[1, 2]],
            direction: 'none',
        });
    });

    it('does not reselect a placeholder for modified arrow keys', () => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            insert: methods.insert,
            restorePlaceholderHighlight: methods.restorePlaceholderHighlight,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();
        state.insert({ latex: '\\widehat{#?}' });
        state.mathField.selection = { ranges: [[0, 0]], direction: 'none' };
        state.mathField.dispatch('keydown', {
            key: 'ArrowRight',
            shiftKey: true,
            preventDefault: () => undefined,
            stopPropagation: () => undefined,
        });

        expect(state.mathField.selection).to.deep.equal({
            ranges: [[0, 0]],
            direction: 'none',
        });
    });

    it('restores the fallback highlight after MathLive rerenders', () => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            insert: methods.insert,
            restorePlaceholderHighlight: methods.restorePlaceholderHighlight,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();
        state.insert({ latex: '\\widehat{#?}' });
        state.mathField.selectionOverlay = null;
        mutationObserverCallbacks[0]();

        expect(state.mathField.selectionOverlay).to.include({
            className: 'ML__selection',
        });
    });

    it('keeps the arrow re-selection after MathLive emits a delayed input event', (done) => {
        const methods = loadEditorMethods();
        const state: any = {
            initEquation: methods.initEquation,
            insert: methods.insert,
            restorePlaceholderHighlight: methods.restorePlaceholderHighlight,
            latex: '',
            mathLiveConfig: {},
            mathField: null,
            sendLatex: () => undefined,
        };

        state.initEquation();
        state.mathField.delayedInput = true;
        state.insert({ latex: '\\widehat{#?}' });
        setTimeout(() => {
            try {
                state.mathField.selection = {
                    ranges: [[0, 0]],
                    direction: 'none',
                };
                state.mathField.dispatch('keydown', {
                    key: 'ArrowRight',
                    preventDefault: () => undefined,
                    stopPropagation: () => undefined,
                });

                expect(state.mathField.selection).to.deep.equal({
                    ranges: [[1, 2]],
                    direction: 'none',
                });
                done();
            } catch (error) {
                done(error);
            }
        });
    });
});
