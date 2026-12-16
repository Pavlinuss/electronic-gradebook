module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable('subjects', {
        id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        name: { type: Sequelize.STRING(100), allowNull: false },
      }, { transaction });
      await queryInterface.addIndex('subjects', [Sequelize.fn('lower', Sequelize.col('name'))], {
        unique: true, name: 'subjects_lower_name_unique', transaction,
      });
      await queryInterface.createTable('assignments', {
        id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        subjectId: { type: Sequelize.INTEGER, allowNull: false },
        title: { type: Sequelize.STRING(150), allowNull: false },
        description: { type: Sequelize.STRING(2000), allowNull: false, defaultValue: '' },
        dueDate: { type: Sequelize.DATEONLY, allowNull: false },
      }, { transaction });
      await queryInterface.addConstraint('assignments', {
        type: 'foreign key', fields: ['subjectId'], name: 'assignments_subject_fk',
        references: { table: 'subjects', field: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', transaction,
      });
      await queryInterface.addIndex('assignments', ['dueDate', 'id'], { transaction });
      await queryInterface.addIndex('assignments', ['subjectId', 'dueDate', 'id'], { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('assignments', { transaction });
      await queryInterface.dropTable('subjects', { transaction });
    });
  },
};
