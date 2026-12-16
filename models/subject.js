module.exports = (sequelize, DataTypes) => sequelize.define('Subject', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  name: { type: DataTypes.STRING(100), allowNull: false },
}, {
  tableName: 'subjects',
  timestamps: false,
});
