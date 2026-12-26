export declare const FORM_NATIVE_FLOW: 'form_message';
export type FormChoice = { id: string; title: string };
export type FormChoiceStep = {
    type: 'choice';
    id: string;
    label: string;
    options: FormChoice[];
    multiple?: boolean;
    allowCustomAnswer?: boolean;
    default?: string | string[];
    button?: string;
};
export type FormTextField = { id: string; label: string; required?: boolean; default?: string };
export type FormTextStep = { type: 'text'; label: string; fields: FormTextField[]; button?: string };
export type FormOptions = { button: string; steps: (FormChoiceStep | FormTextStep)[] };
export type FormAnswers = Record<string, string | string[]>;
export declare function buildFormNativeFlow(form: FormOptions): {
    buttons: { name: string; buttonParamsJson: string }[];
    messageParamsJson: string;
    messageVersion: number;
};
export declare function makeFormContent(options: { body?: string; footer?: string; header?: any; form: FormOptions }): any;
export declare function parseFormAnswers(params: unknown): FormAnswers | undefined;
