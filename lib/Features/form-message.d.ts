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
export type FormTextStep = { type: 'text'; id?: string; label: string; fields: FormTextField[]; button?: string };
export type FormOptions = { button: string; rootId?: string; steps: (FormChoiceStep | FormTextStep)[] };
export type A2UIFormRoot = { id: string; component: 'form'; children: string[] };
export type A2UIFormChoicePicker = {
    id: string; component: 'ChoicePicker'; variant: 'mutuallyExclusive' | 'multipleSelection';
    label: string; options: FormChoice[]; allow_custom_answer: boolean;
    default_id?: string | string[]; button?: string;
};
export type A2UIFormInputFields = {
    id: string; component: 'InputFields'; label: string;
    fields: (FormTextField & { type: 'text' })[]; button?: string;
};
export type A2UIFormComponent = A2UIFormRoot | A2UIFormChoicePicker | A2UIFormInputFields;
export type FormAnswers = Record<string, string | string[]>;
export declare function buildFormNativeFlow(form: FormOptions): {
    buttons: { name: string; buttonParamsJson: string }[];
    messageParamsJson: string;
    messageVersion: number;
};
export declare function makeFormContent(options: { body?: string; footer?: string; header?: any; form: FormOptions }): any;
export declare function a2uiForm(id: string, children?: string[]): A2UIFormRoot;
export declare function a2uiInputFields(id: string, options: { label: string; fields: (FormTextField & { type?: 'text' })[]; button?: string }): A2UIFormInputFields;
export declare function a2uiFormNativeFlow(components: A2UIFormComponent[], options: { button: string }): {
    buttons: { name: string; buttonParamsJson: string }[];
    messageParamsJson: string;
    messageVersion: number;
};
export declare function parseFormAnswers(params: unknown): FormAnswers | undefined;
