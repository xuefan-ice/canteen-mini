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
    this.setData({
      targetType: options.targetType || 'post',
      targetId: options.targetId || '',
      targetTitle: decodeURIComponent(options.title || ''),
      typeText: options.targetType === 'window' ? '窗口' : '帖子'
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

    api
      .submitReport({
        targetType: this.data.targetType,
        targetId: this.data.targetId,
        targetTitle: this.data.targetTitle,
        reason: this.data.reasons[this.data.reasonIndex],
        desc: this.data.desc.trim(),
        images: this.data.images
      })
      .then(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
        wx.showModal({
          title: '举报已提交',
          content: '我们会在 1 个工作日内处理，感谢你帮忙维护社区环境。',
          showCancel: false,
          confirmText: '好的',
          success: () => wx.navigateBack()
        });
      })
      .catch((err) => {
        console.error('[report] 提交失败', err);
        this.setData({ submitting: false });
        wx.showToast({ title: '提交失败，请重试', icon: 'none' });
      });
  }
});
