const store = require('../../utils/store');

Page({
  data: {
    user: null,
    realName: '',
    studentId: '',
    email: '',
    submitting: false
  },

  onShow() {
    this.setData({ user: store.getUser() });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  submit() {
    const name = this.data.realName.trim();
    const sid = this.data.studentId.trim();
    const email = this.data.email.trim();

    if (name.length < 2) {
      wx.showToast({ title: '请填写真实姓名', icon: 'none' });
      return;
    }
    if (!/^\d{8,14}$/.test(sid)) {
      wx.showToast({ title: '学号应为 8-14 位数字', icon: 'none' });
      return;
    }
    if (!/^[\w.-]+@[\w-]+(\.[\w-]+)+$/.test(email)) {
      wx.showToast({ title: '邮箱格式不正确', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });

    // 真实项目里这一步要把姓名 / 学号 / 邮箱发给后端核对学籍库，
    // 课程作业阶段先做前端格式校验 + 本地标记，避免伪造一个假接口。
    setTimeout(() => {
      store.saveUser({
        verified: true,
        realName: name,
        studentId: sid,
        email: email
      });
      this.setData({ submitting: false, user: store.getUser() });
      wx.showToast({ title: '认证成功', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 800);
    }, 600);
  },

  cancelAuth() {
    wx.showModal({
      title: '取消认证',
      content: '取消后你的帖子将不再显示「已认证」标识。',
      success: (res) => {
        if (!res.confirm) return;
        store.saveUser({ verified: false, studentId: '', email: '' });
        this.setData({ user: store.getUser() });
        wx.showToast({ title: '已取消', icon: 'none' });
      }
    });
  }
});
