const api = require('../../utils/api');
const store = require('../../utils/store');

Page({
  data: {
    user: {},
    roleTab: 'student',
    realName: '',
    studentId: '',
    email: '',
    code: '',
    submitting: false
  },

  onShow() {
    const user = store.getUser();
    this.setData({ user: user, roleTab: 'student' });
  },

  switchRole(e) {
    this.setData({ roleTab: e.currentTarget.dataset.role });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  onCodeInput(e) {
    this.setData({ code: e.detail.value });
  },

  /* ---------------- 学生认证 ---------------- */

  submitStudent() {
    const name = this.data.realName.trim();
    const sid = this.data.studentId.trim();
    const email = this.data.email.trim();

    if (name.length < 2) {
      wx.showToast({ title: '请填写真实姓名', icon: 'none' });
      return;
    }
    if (!/^\d{10}$/.test(sid)) {
      wx.showToast({ title: '学号应为 10 位数字', icon: 'none' });
      return;
    }
    if (!/^[\w.-]+@[\w-]+(\.[\w-]+)+$/.test(email)) {
      wx.showToast({ title: '邮箱格式不正确', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    api
      .verifyStudent({ realName: name, studentId: sid, email: email })
      .then(() => {
        getApp().globalData.postsDirty = true;
        this.setData({ submitting: false, user: store.getUser() });
        wx.showToast({ title: '认证成功', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 800);
      })
      .catch((err) => {
        console.error('[auth] 学生认证失败', err);
        this.setData({ submitting: false });
        wx.showToast({ title: (err && err.message) || '认证失败', icon: 'none' });
      });
  },

  /* ---------------- 管理员认证 ---------------- */

  submitAdmin() {
    const code = this.data.code.trim();
    if (!code) {
      wx.showToast({ title: '请输入邀请码', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    api
      .verifyAdmin(code)
      .then(() => {
        getApp().globalData.postsDirty = true;
        this.setData({ submitting: false, user: store.getUser(), code: '' });
        wx.showToast({ title: '已成为管理员', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 800);
      })
      .catch((err) => {
        console.error('[auth] 管理员认证失败', err);
        this.setData({ submitting: false });
        wx.showModal({
          title: '验证未通过',
          content: (err && err.message) || '请向维护者确认邀请码后再试。',
          showCancel: false
        });
      });
  },

  /* ---------------- 取消认证 ---------------- */

  cancelAuth() {
    wx.showModal({
      title: '取消认证',
      content: '取消后你的帖子将不再显示「已认证」标识。',
      success: (res) => {
        if (!res.confirm) return;
        store.saveUser({
          verified: false,
          role: 'student',
          realName: '',
          studentId: '',
          email: ''
        });
        // 云端也要取消，否则下次启动同步会把「已认证」拉回来
        api.updateProfile({ verified: false }).catch(() => {});
        this.setData({ user: store.getUser() });
        getApp().globalData.userDirty = true;
        getApp().globalData.postsDirty = true;
        wx.showToast({ title: '已取消', icon: 'success' });
      }
    });
  }
});
