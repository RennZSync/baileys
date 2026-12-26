/** A2UI v0.9 basic catalog (a2ui.org) — lihat lib/Utils/a2ui.js. */
export declare const A2UI_BASIC_CATALOG_ID: 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json';
export declare const A2UI_BASIC_COMPONENTS: readonly string[];
export declare const A2UI_BASIC_FUNCTIONS: readonly string[];
export declare const A2UI_ICON_NAMES: readonly string[];
export declare const A2UI_ENUMS: Readonly<Record<string, readonly string[]>>;
export declare const A2UI_COMPONENT_PROPS: Readonly<Record<string, readonly string[]>>;

export type A2UIPathBinding = { path: string };
export type A2UIFunctionCall = { call: string; args: Record<string, any>; returnType?: string };
export type A2UIDynamicString = string | A2UIPathBinding | A2UIFunctionCall;
export type A2UIDynamicNumber = number | A2UIPathBinding | A2UIFunctionCall;
export type A2UIDynamicBoolean = boolean | A2UIPathBinding | A2UIFunctionCall;
export type A2UIDynamicStringList = string[] | A2UIPathBinding | A2UIFunctionCall;
export type A2UIChildList = string[] | { componentId: string; path: string };
export type A2UIAction =
    | { event: { name: string; context?: Record<string, any> } }
    | { functionCall: A2UIFunctionCall };
export type A2UICheck = { condition: A2UIFunctionCall; message: string };
export type A2UIComponent = { id: string; component: string; weight?: number; accessibility?: Record<string, any>; [key: string]: any };
export type A2UITheme = { primaryColor?: string; iconUrl?: string; agentDisplayName?: string; [key: string]: any };
export type A2UIEnvelope = { version: string; [key: string]: any };
export type A2UICommonOptions = { id?: string; weight?: number; accessibility?: Record<string, any> };

export declare function a2uiPath(path: string): A2UIPathBinding;
export declare const a2uiBind: typeof a2uiPath;
export declare function a2uiTemplate(componentId: string, path: string): { componentId: string; path: string };
export declare function a2uiCall(name: string, args?: Record<string, any>, options?: { returnType?: string; allowCustom?: boolean }): A2UIFunctionCall;
export declare const a2uiFunctions: Readonly<{
    required(value: any): A2UIFunctionCall;
    regex(value: any, pattern: string): A2UIFunctionCall;
    length(value: any, options: { min?: number; max?: number }): A2UIFunctionCall;
    numeric(value: any, options: { min?: number; max?: number }): A2UIFunctionCall;
    email(value: any): A2UIFunctionCall;
    formatString(value: any): A2UIFunctionCall;
    formatNumber(value: any, options?: { decimals?: any; grouping?: any }): A2UIFunctionCall;
    formatCurrency(value: any, currency: any, options?: { decimals?: any; grouping?: any }): A2UIFunctionCall;
    formatDate(value: any, format: string): A2UIFunctionCall;
    pluralize(value: any, forms: Record<string, any>): A2UIFunctionCall;
    openUrl(url: string): A2UIFunctionCall;
    and(...values: any[]): A2UIFunctionCall;
    or(...values: any[]): A2UIFunctionCall;
    not(value: any): A2UIFunctionCall;
}>;
export declare function a2uiCheck(condition: A2UIFunctionCall, message: string): A2UICheck;
export declare function a2uiEventAction(name: string, context?: Record<string, any>): A2UIAction;
export declare function a2uiFunctionAction(callOrName: A2UIFunctionCall | string, args?: Record<string, any>): A2UIAction;
export declare function a2uiAction(input: string | Record<string, any>): A2UIAction;
export declare function a2uiClientAction(options: {
    name: string; surfaceId: string; sourceComponentId?: string;
    context?: Record<string, any>; timestamp?: string | Date; version?: string;
}): A2UIEnvelope;
export declare function parseA2UIAction(payload: any): {
    version: string; name: string; surfaceId?: string;
    sourceComponentId?: string; timestamp?: string; context: Record<string, any>;
};

export declare function validateA2UIBasic(components: A2UIComponent[], options?: {
    root?: string | null; strict?: boolean; allowUnknownComponents?: boolean;
}): A2UIComponent[];
export declare const a2uiValidateComponents: typeof validateA2UIBasic;
export declare function validateA2UITheme(theme: A2UITheme): A2UITheme;

export declare function a2uiBasicText(id: string, text: A2UIDynamicString, options?: { variant?: string } & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiBasicImage(id: string, url: A2UIDynamicString, options?: { variant?: string; fit?: string; description?: A2UIDynamicString } & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiIcon(id: string, name: string | { svgPath: string } | A2UIPathBinding, options?: Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiVideo(id: string, url: A2UIDynamicString, options?: Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiAudioPlayer(id: string, url: A2UIDynamicString, options?: { description?: A2UIDynamicString } & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiBasicRow(id: string, children?: A2UIChildList, options?: { justify?: string; align?: string } & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiBasicColumn(id: string, children?: A2UIChildList, options?: { justify?: string; align?: string } & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiList(id: string, children?: A2UIChildList, options?: { direction?: string; align?: string; listStyle?: string } & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiBasicCard(id: string, child: string, options?: Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiTabs(id: string, tabs: Array<{ title: A2UIDynamicString; child: string }>, options?: Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiModal(id: string, trigger: string | { trigger: string; content: string }, content?: string, options?: Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiDivider(id: string, options?: { axis?: string } & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiButton(id: string, child: string, options?: {
    variant?: string; action?: A2UIAction | string | Record<string, any>;
    event?: string | { name: string; context?: Record<string, any> };
    functionCall?: A2UIFunctionCall; checks?: A2UICheck[];
} & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiTextField(id: string, label: A2UIDynamicString, options?: {
    value?: A2UIDynamicString; variant?: string; validationRegexp?: string; checks?: A2UICheck[];
} & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiCheckBox(id: string, label: A2UIDynamicString, options?: {
    value?: A2UIDynamicBoolean; checks?: A2UICheck[];
} & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiChoicePicker(id: string, form: {
    label: string; variant?: 'mutuallyExclusive' | 'multipleSelection';
    options: Array<{ id: string; title: string }>; allowCustomAnswer?: boolean;
    default?: string | string[]; button?: string;
}): {
    id: string; component: 'ChoicePicker'; variant: 'mutuallyExclusive' | 'multipleSelection';
    label: string; options: Array<{ id: string; title: string }>;
    allow_custom_answer: boolean; default_id?: string | string[]; button?: string;
};
export declare function a2uiChoicePicker(id: string, label: A2UIDynamicString | Array<{ label: A2UIDynamicString; value: string }>, options?: any, extra?: {
    value?: A2UIDynamicStringList; variant?: string; displayStyle?: string;
    filterable?: boolean; checks?: A2UICheck[]; label?: A2UIDynamicString;
} & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiSlider(id: string, label?: A2UIDynamicString | Record<string, any>, options?: {
    value?: A2UIDynamicNumber; max?: number; min?: number; checks?: A2UICheck[];
} & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare function a2uiDateTimeInput(id: string, label?: A2UIDynamicString | Record<string, any>, options?: {
    value?: A2UIDynamicString; enableDate?: boolean; enableTime?: boolean;
    min?: A2UIDynamicString; max?: A2UIDynamicString; checks?: A2UICheck[];
} & Omit<A2UICommonOptions, 'id'>): A2UIComponent;
export declare const a2uiBasic: Readonly<Record<string, (...args: any[]) => A2UIComponent>>;

export declare function a2uiCreateSurface(options: {
    surfaceId: string; catalogId?: string; theme?: A2UITheme;
    sendDataModel?: boolean; version?: string;
}): A2UIEnvelope;
export declare function a2uiUpdateComponents(surfaceId: string, components: A2UIComponent[], options?: {
    version?: string; validate?: boolean; strict?: boolean; allowUnknownComponents?: boolean;
}): A2UIEnvelope;
export declare function a2uiUpdateDataModel(surfaceId: string, valueOrOptions?: any, maybeOptions?: Record<string, any>): A2UIEnvelope;
export declare function a2uiRemoveDataModel(surfaceId: string, path: string, options?: { version?: string }): A2UIEnvelope;
export declare function a2uiDeleteSurface(surfaceId: string, options?: { version?: string }): A2UIEnvelope;
export declare function a2uiEnvelopes(components: A2UIComponent[], options?: {
    surfaceId?: string; catalogId?: string; theme?: A2UITheme; sendDataModel?: boolean;
    dataModel?: any; dataUpdates?: Array<Record<string, any>>; version?: string;
    validate?: boolean; strict?: boolean; allowUnknownComponents?: boolean;
}): A2UIEnvelope[];

export declare function resolveA2UIPath(model: any, path: string, scope?: any): any;
export declare function a2uiResolveValue(value: any, model: any, scope?: any): any;
export declare function applyA2UIDataModel(model: any, update: A2UIEnvelope | { path?: string; value?: any }): any;

export declare class A2UI {
    constructor(options?: {
        catalogId?: string; version?: string; surfaceId?: string;
        theme?: A2UITheme; sendDataModel?: boolean; dataModel?: any;
    });
    add(component: A2UIComponent): string;
    component(name: string, props?: Record<string, any>, options?: { id?: string }): string;
    has(id: string): boolean;
    get(id: string): A2UIComponent | undefined;
    remove(id: string): boolean;
    components(): A2UIComponent[];
    text(text: A2UIDynamicString, options?: { variant?: string } & A2UICommonOptions): string;
    image(url: A2UIDynamicString, options?: { variant?: string; fit?: string; description?: A2UIDynamicString } & A2UICommonOptions): string;
    icon(name: string | { svgPath: string } | A2UIPathBinding, options?: A2UICommonOptions): string;
    video(url: A2UIDynamicString, options?: A2UICommonOptions): string;
    audioPlayer(url: A2UIDynamicString, options?: { description?: A2UIDynamicString } & A2UICommonOptions): string;
    checkbox(label: A2UIDynamicString, options?: { value?: A2UIDynamicBoolean; checks?: A2UICheck[] } & A2UICommonOptions): string;
    checkBox(label: A2UIDynamicString, options?: { value?: A2UIDynamicBoolean; checks?: A2UICheck[] } & A2UICommonOptions): string;
    textField(label: A2UIDynamicString, options?: {
        value?: A2UIDynamicString; variant?: string; validationRegexp?: string; checks?: A2UICheck[];
    } & A2UICommonOptions): string;
    button(childId: string, options?: {
        variant?: string; action?: A2UIAction | string | Record<string, any>;
        event?: string | { name: string; context?: Record<string, any> };
        functionCall?: A2UIFunctionCall; checks?: A2UICheck[];
    } & A2UICommonOptions): string;
    card(childId: string, options?: A2UICommonOptions): string;
    column(children?: A2UIChildList, options?: { justify?: string; align?: string } & A2UICommonOptions): string;
    row(children?: A2UIChildList, options?: { justify?: string; align?: string } & A2UICommonOptions): string;
    list(children?: A2UIChildList, options?: { direction?: string; align?: string; listStyle?: string } & A2UICommonOptions): string;
    tabs(tabs: Array<{ title: A2UIDynamicString; child: string }>, options?: A2UICommonOptions): string;
    modal(trigger: string | { trigger: string; content: string; id?: string }, content?: string, options?: A2UICommonOptions): string;
    divider(options?: string | ({ axis?: string } & A2UICommonOptions)): string;
    choicePicker(label: A2UIDynamicString, options: Array<{ label: A2UIDynamicString; value: string } | string>, extra?: {
        value?: A2UIDynamicStringList; variant?: string; displayStyle?: string;
        filterable?: boolean; checks?: A2UICheck[];
    } & A2UICommonOptions): string;
    slider(label?: A2UIDynamicString | Record<string, any>, options?: {
        value?: A2UIDynamicNumber; max?: number; min?: number; checks?: A2UICheck[];
    } & A2UICommonOptions): string;
    dateTimeInput(label?: A2UIDynamicString | Record<string, any>, options?: {
        value?: A2UIDynamicString; enableDate?: boolean; enableTime?: boolean;
        min?: A2UIDynamicString; max?: A2UIDynamicString; checks?: A2UICheck[];
    } & A2UICommonOptions): string;
    root(children: string[] | A2UIChildList | 'root', options?: {
        component?: string; justify?: string; align?: string; direction?: string;
    }): this;
    setDataModel(valueOrPath: any, value?: any): this;
    updateData(path: string, value?: any): this;
    setTheme(theme: A2UITheme): this;
    setSendDataModel(sendDataModel?: boolean): this;
    listCard(options: { title: string; items: Array<Record<string, any>>; fallbackText?: string; uuid?: string }): this;
    fallbackText(): string;
    envelopes(options?: {
        surfaceId?: string; catalogId?: string; theme?: A2UITheme;
        sendDataModel?: boolean; dataModel?: any; strict?: boolean;
    }): A2UIEnvelope[];
    createSurfaceEnvelope(options?: Record<string, any>): A2UIEnvelope;
    updateComponentsEnvelope(options?: Record<string, any>): A2UIEnvelope;
    updateDataModelEnvelope(path?: string, value?: any, options?: { surfaceId?: string }): A2UIEnvelope;
    deleteSurfaceEnvelope(options?: { surfaceId?: string }): A2UIEnvelope;
    build(options?: {
        uuid?: string; surfaceId?: string; type?: string; wrapped?: boolean;
        legacy?: boolean; sendDataModel?: boolean; theme?: A2UITheme;
        dataModel?: any; strict?: boolean;
    }): { uuid: string; data: string; type: string; fallback: string };
}

export declare function sendA2UIWidget(client: any, jid: string, options: {
    a2ui: A2UI | A2UIComponent[]; bodyText?: string; header?: any; footer?: any;
    buttons?: Array<Record<string, any>>; contextInfo?: Record<string, any>;
    expiration?: number; quoted?: any; type?: string; wrapped?: boolean;
    legacy?: boolean; singleScreen?: boolean; flowName?: string;
    surfaceId?: string; theme?: A2UITheme; sendDataModel?: boolean; dataModel?: any;
}): Promise<any>;

export declare function makeA2UIAudio(options: {
    url: string; title?: string; description?: string; bodyText?: string;
}): { a2ui: A2UI; bodyText: string; url: string; title: string; description?: string };

export declare const A2UI_FOOTER_AUDIO_UNVERIFIED: string;
export declare function makeA2UIFooterAudio(options: {
    a2ui?: A2UI | A2UIComponent[]; audioMessage?: Record<string, any>; url?: string;
    title?: string; description?: string; bodyText?: string; footerText?: string;
    mimetype?: string; ptt?: boolean; seconds?: number;
    buttons?: Array<Record<string, any>>; contextInfo?: Record<string, any>; type?: string;
}): { interactiveMessage: Record<string, any> };
export declare function sendA2UIFooterAudio(client: any, jid: string, options: {
    url?: string; audioMessage?: Record<string, any>; title?: string; description?: string;
    bodyText?: string; footerText?: string; a2ui?: A2UI | A2UIComponent[];
    mimetype?: string; ptt?: boolean; seconds?: number; quoted?: any;
    buttons?: Array<Record<string, any>>; flowName?: string;
}): Promise<any>;
export declare function sendA2UIWithAudio(client: any, jid: string, options: {
    url: string; title?: string; description?: string; bodyText?: string;
    mode?: 'player' | 'pair' | 'footer'; order?: 'audio-first' | 'widget-first';
    ptt?: boolean; mimetype?: string; seconds?: number;
    quoted?: any; footer?: any; footerText?: string; audioMessage?: Record<string, any>;
    a2ui?: A2UI | A2UIComponent[]; buttons?: Array<Record<string, any>>;
}): Promise<{ mode: string; widget: any; audio: any }>;
export declare const sendA2UIAudio: typeof sendA2UIWithAudio;

declare const _default: {
    A2UI: typeof A2UI;
    sendA2UIWidget: typeof sendA2UIWidget;
    makeA2UIAudio: typeof makeA2UIAudio;
    makeA2UIFooterAudio: typeof makeA2UIFooterAudio;
    sendA2UIFooterAudio: typeof sendA2UIFooterAudio;
    sendA2UIWithAudio: typeof sendA2UIWithAudio;
    A2UI_FOOTER_AUDIO_UNVERIFIED: typeof A2UI_FOOTER_AUDIO_UNVERIFIED;
    sendA2UIAudio: typeof sendA2UIAudio;
    a2uiBasic: typeof a2uiBasic;
    a2uiFunctions: typeof a2uiFunctions;
    a2uiEnvelopes: typeof a2uiEnvelopes;
    validateA2UIBasic: typeof validateA2UIBasic;
};
export default _default;
