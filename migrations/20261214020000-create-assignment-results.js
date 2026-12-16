const table = 'assignment_results';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(table, {
        id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        assignment_id: { type: Sequelize.INTEGER, allowNull: false },
        student_user_id: { type: Sequelize.INTEGER, allowNull: false },
        score: { type: Sequelize.INTEGER, allowNull: false },
        explanation: { type: Sequelize.STRING(1000), allowNull: false },
        graded_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        graded_by: { type: Sequelize.INTEGER, allowNull: false },
      }, { transaction });

      for (const [field, target, name] of [
        ['assignment_id', 'assignments', 'assignment_results_assignment_fk'],
        ['student_user_id', 'users', 'assignment_results_student_fk'],
        ['graded_by', 'users', 'assignment_results_grader_fk'],
      ]) {
        await queryInterface.addConstraint(table, {
          fields: [field], type: 'foreign key', name,
          references: { table: target, field: 'id' },
          onDelete: 'RESTRICT', onUpdate: 'RESTRICT', transaction,
        });
      }
      await queryInterface.addConstraint(table, {
        fields: ['assignment_id', 'student_user_id'], type: 'unique',
        name: 'assignment_results_assignment_student_unique', transaction,
      });

      // PostgreSQL's default btrim only removes spaces. Match String.prototype.trim's
      // whitespace set explicitly so writes outside the API obey the same invariant.
      await queryInterface.sequelize.query(String.raw`
        ALTER TABLE "assignment_results"
        ADD CONSTRAINT "assignment_results_score_check" CHECK ("score" BETWEEN 2 AND 5),
        ADD CONSTRAINT "assignment_results_explanation_check" CHECK (
          char_length("explanation") BETWEEN 1 AND 1000
          AND "explanation" = btrim("explanation", U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
        )
      `, { transaction });
      await queryInterface.addIndex(table, ['student_user_id', 'graded_at', 'id'], {
        name: 'assignment_results_student_latest_idx', transaction,
      });
      await queryInterface.addIndex(table, ['graded_by'], { name: 'assignment_results_grader_idx', transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction((transaction) => queryInterface.dropTable(table, { transaction }));
  },
};
