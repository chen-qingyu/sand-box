#ifndef TOOL_H
#define TOOL_H

#include <QSqlDatabase>
#include <QString>
#include <QStringList>
#include <QTableWidget>

class Tool
{
public:
    static const QString DATETIME_FORMAT;

    static void setTableHeaders(QTableWidget* table, const QStringList& horizontalLabels);
    static void appendTableRow(QTableWidget* table, const QStringList& items);

    static void openDatabase();
    static void closeDatabase();

    static void loadMissions();
    static void loadStations();
    static void loadEquipmentData(int missionId);

    static void messageHandler(QtMsgType type, const QMessageLogContext& context, const QString& message);

private:
    static QSqlDatabase db;
};

#endif // TOOL_H
