#ifndef DATABASE_H
#define DATABASE_H

#include <QSqlDatabase>

class Database
{
public:
    static void openDatabase();
    static void closeDatabase();

    static void loadMissions();
    static void loadStations();
    static void loadEquipmentData(int missionId);

private:
    static QSqlDatabase m_db;
};

#endif // DATABASE_H
