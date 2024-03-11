import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import { h, Component } from 'preact';
import { bind } from 'decko';

function noop() { /* empty */ }

interface IProps
{
    width?: string;
    height?: string;
    value?: string;
    defaultValue?: string,
    language?: string,
    theme?: string,
    options?: monaco.editor.IEditorConstructionOptions,
    editorDidMount?: (editor: monaco.editor.IStandaloneCodeEditor, model: monaco.editor.ITextModel) => void,
    editorWillMount?: () => void,
    onChange?: (value: string, event: any) => void,
    requireConfig?: any,
}

export class MonacoEditor extends Component<IProps, {}>
{
    editor: monaco.editor.IStandaloneCodeEditor;
    model: monaco.editor.ITextModel;

    private _currentValue: string;
    private _preventTriggerChangeEvent: boolean;
    private _containerElement: HTMLDivElement;

    constructor(props: IProps, context: any)
    {
        super(props, context);

        this.editor = null;

        this._currentValue = props.value;
        this._preventTriggerChangeEvent = false;
        this._containerElement = null;
    }

    componentDidMount()
    {
        this.initMonaco();
    }

    componentWillUnmount()
    {
        this.destroyMonaco();
    }

    componentDidUpdate(prevProps: IProps)
    {
        if (this.props.value !== this._currentValue)
        {
            // Always refer to the latest value
            this._currentValue = this.props.value;

            // Consider the situation of rendering 1+ times before the editor mounted
            if (this.editor)
            {
                this._preventTriggerChangeEvent = true;
                this.editor.pushUndoStop();
                this.model.pushEditOperations(
                    [],
                    [
                        {
                            range: this.model.getFullModelRange(),
                            text: this._currentValue,
                        },
                    ],
                    undefined,
                );
                this.editor.popUndoStop();
                this._preventTriggerChangeEvent = false;
            }
        }

        if (prevProps.language !== this.props.language)
        {
            monaco.editor.setModelLanguage(this.editor.getModel(), this.props.language);
        }

        if (prevProps.theme !== this.props.theme)
        {
            monaco.editor.setTheme(this.props.theme);
        }
    }

    editorWillMount()
    {
        const { editorWillMount } = this.props;

        editorWillMount();
    }

    editorDidMount(editor: monaco.editor.IStandaloneCodeEditor, model: monaco.editor.ITextModel)
    {
        const { editorDidMount, onChange } = this.props;

        editorDidMount(editor, model);

        editor.onDidChangeModelContent((event) =>
        {
            const value = editor.getValue();

            // Always refer to the latest value
            this._currentValue = value;

            // Only invoking when user input changed
            if (!this._preventTriggerChangeEvent)
            {
                onChange(value, event);
            }
        });
    }

    @bind
    containerDidMount(containerElement: HTMLDivElement)
    {
        this._containerElement = containerElement;
    }

    initMonaco()
    {
        if (!this._containerElement)
            return;

        const value = this.props.value !== null ? this.props.value : this.props.defaultValue;
        const { language, theme, options } = this.props;

        // Before initializing monaco editor
        this.editorWillMount();

        this.model = monaco.editor.createModel(value, language);
        this.editor = monaco.editor.create(this._containerElement, {
            model: this.model,
            theme,
            ...options,
        });

        // After initializing monaco editor
        this.editorDidMount(this.editor, this.model);
    }

    destroyMonaco()
    {
        if (typeof this.editor !== 'undefined')
        {
            this.editor.dispose();
        }
    }

    render()
    {
        const { width, height } = this.props;
        const fixedWidth = width.toString().indexOf('%') !== -1 ? width : `${width}px`;
        const fixedHeight = height.toString().indexOf('%') !== -1 ? height : `${height}px`;
        const style = {
            width: fixedWidth,
            height: fixedHeight,
        };

        return <div ref={this.containerDidMount} style={style} className="react-monaco-editor-container"/>;
    }
}

MonacoEditor.defaultProps = {
    width: '100%',
    height: '100%',
    value: null,
    defaultValue: '',
    language: 'javascript',
    theme: 'vs',
    options: {},
    editorDidMount: noop,
    editorWillMount: noop,
    onChange: noop,
    requireConfig: {},
};
