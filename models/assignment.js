module.exports = (sequelize, DataTypes) => sequelize.define('Assignment', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  subjectId: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(150), allowNull: false },
  description: { type: DataTypes.STRING(2000), allowNull: false, defaultValue: '' },
  dueDate: { type: DataTypes.DATEONLY, allowNull: false },
}, {
  tableName: 'assignments',
  timestamps: false,
});
