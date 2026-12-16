module.exports = (sequelize, DataTypes) => sequelize.define('AssignmentResult', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  assignmentId: { type: DataTypes.INTEGER, allowNull: false, field: 'assignment_id' },
  studentUserId: { type: DataTypes.INTEGER, allowNull: false, field: 'student_user_id' },
  score: { type: DataTypes.INTEGER, allowNull: false },
  explanation: { type: DataTypes.STRING(1000), allowNull: false },
  gradedAt: { type: DataTypes.DATE, allowNull: false, field: 'graded_at', defaultValue: DataTypes.NOW },
  gradedBy: { type: DataTypes.INTEGER, allowNull: false, field: 'graded_by' },
}, {
  tableName: 'assignment_results',
  timestamps: false,
});
