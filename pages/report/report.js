const api = require('../../utils/api');

const MAX_IMAGES = 3;

Page({
  data: {
    targetType: 'post',
    targetId: '',
    targetTitle: '',

    reasons: api.REPORT_REASONS,
    reasonIndex: -1,

    desc: '',
    images: [],
    submitting: false,
    maxImages: MAX_IMAGES,
    typeText: '帖子'
  },

  onLoad(options) {
    const t = options.targetType || 'post';
    this.setData({
      targetType: t,
      targetId: options.targetId || '',
      targetTitle: decodeURIComponent(options.title || ''),
      typeText: t === 'window' ? '窗口' : t === 'comment' ? '评论' : '帖子'
    });
  },

  /* ---------------- 表单 ---------------- */

  onReasonTap(e) {
    this.setData({ reasonIndex: Number(e.currentTarget.dataset.index) });
  },

  onDescInput(e) {
    this.setData({ desc: e.detail.value });
  },

  chooseImage() {
    const remain = MAX_IMAGES - this.data.images.length;
    if (remain <= 0) {
      wx.showToast({ title: '最多 ' + MAX_IMAGES + ' 张', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: (res) => {
        const images = this.data.images.concat(
          (res.tempFiles || []).map((f) => f.tempFilePath)
        );
        this.setData({ images: images });
      }
    });
  },

  removeImage(e) {
    const index = e.currentTarget.dataset.index;
    const images = this.data.images.slice();
    images.splice(index, 1);
    this.setData({ images: images });
  },

  /* ---------------- 提交 ---------------- */

  submit() {
    if (this.data.reasonIndex < 0) {
      wx.showToast({ title: '请选择举报原因', icon: 'none' });
      return;
    }
    if (this.data.submitting) return;

    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中…', mask: true });

    this.uploadImages()
      .then((images) => {
        return api.submitReport({
          targetType: this.data.targetType,
          targetId: this.data.targetId,
          targetTitle: this.data.targetTitle,
          reason: this.data.reasons[this.data.reasonIndex],
          desc: this.data.desc.trim(),
          images: images
        });
      })
      .then(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
        wx.showModal({
          title: '举报已提交',
          content: '我们会在 1 个工作日内处理。可在「我的 → 我的举报」查看进度。',
          showCancel: false,
          confirmText: '好的',
          success: () => wx.navigateBack()
        });
      })
      .catch((err) => {
        wx.hideLoading();
        console.error('[report] 提交失败', err);
        this.setData({ submitting: false });
        wx.showToast({ title: (err && err.message) || '提交失败，请重试', icon: 'none' });
      });
  },

  uploadImages() {
    const list = this.data.images || [];
    if (!list.length) return Promise.resolve([]);

    return api.boot().then((mode) => {
      if (mode !== 'cloud' || !wx.cloud) return list;
      const tasks = list.map((filePath, i) => {
        const ext = (String(filePath).match(/\.(\w+)$/) || [, 'jpg'])[1];
        return wx.cloud
          .uploadFile({
            cloudPath: 'reports/' + Date.now() + '_' + i + '.' + ext,
            filePath: filePath
          })
          .then((res) => res.fileID)
          .catch((err) => {
            console.error('[report] 截图上传失败', err);
            throw new Error('截图上传失败，请检查网络后重试');
          });
      });
      return Promise.all(tasks);
    });
  }
});
