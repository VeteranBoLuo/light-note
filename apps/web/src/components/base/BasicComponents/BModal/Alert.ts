// 实现使用函数调用message组件的逻辑
//   引入 创建虚拟节点 和渲染方法
import { createVNode, isVNode, render, type VNode } from 'vue';
// 引入信息提示组件
import modal from './BAlert.vue';

// 准备dom容器
const div = document.createElement('div');
// 添加类名
div.setAttribute('class', 'alert-container');
// 添加到body上
document.body.appendChild(div);
export interface AlertCheckbox {
  label: string;
  value: string;
  title: string;
  content: string;
}

let modalParams;
function sendInfo(params) {
  const { title, okText, okType, cancelText, content, onOk, footer, choices, defaultChoice, choiceLabel, choiceHint } =
    params;
  modalParams = params;
  const divs: any = document.getElementsByClassName('bAlert');
  if (divs.length > 0) {
    render(null, div);
  }
  // 创建虚拟节点   第一个参数为要创建的虚拟节点  第二个参数为props的参数
  const vNode = createVNode(modal, {
    title,
    mobilePlacement: params.mobilePlacement,
    okText,
    okType,
    cancelText,
    content: isVNode(content) ? '' : content,
    footer,
    choices,
    defaultChoice,
    choiceLabel,
    choiceHint,
    keyboard: params.keyboard,
    checkbox: params.checkbox,
  }, isVNode(content) ? { default: () => content } : undefined);
  // 把虚拟节点渲染DOM容器中
  render(vNode, div);
}
function destroy() {
  render(null, div);
}
function onOk(value?: string) {
  modalParams.onOk?.(value);
  destroy();
}
function onCancel() {
  modalParams.onCancel?.();
  destroy();
}
export default {
  alert(params: {
    title: string;
    mobilePlacement?: 'center' | 'bottom';
    keyboard?: boolean;
    checkbox?: AlertCheckbox;
    okText?: string;
    okType?: 'primary' | 'danger' | 'success' | 'function';
    cancelText?: string;
    content: string | VNode;
    choices?: { value: string; label: string; description?: string; confirmText?: string }[];
    defaultChoice?: string;
    choiceLabel?: string;
    choiceHint?: string;
    onOk?: any;
    onCancel?: any;
    footer?: {
      label: string;
      type?: 'primary' | 'dashed' | 'success' | 'danger';
      function?: any;
    }[];
  }) {
    sendInfo(params);
  },
  destroy,
  onOk,
  onCancel,
};
